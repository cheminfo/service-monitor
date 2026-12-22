import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import type { DependentRoutes } from '../access/dependentRoutes.ts';
import { guardAccess } from '../access/guardAccess.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';
import { addRule, on, ruleEveryone } from './guardedServer.ts';

const MINUTE = 60_000;
const ONE = [{ requests: 1, windowMs: MINUTE }];
const TWO = [{ requests: 2, windowMs: MINUTE }];
const ADDRESS = '203.0.113.5';
const REPORT: DependentRoutes = {
  '/report': [{ route: '/items', part: 'full' }, { route: '/users' }],
};

test('a route that depends on others is not one the rules name', async () => {
  const store = await openStore();
  store.access.declareRoutes([
    { route: '/report', part: null, needsToken: false },
  ]);
  ruleEveryone(store, [on('/items', 'allow'), on('/report', 'allow')]);
  await serveReport(store);

  expect(store.access.routes()).toStrictEqual([
    { route: '/items', part: null, needsToken: false },
    { route: '/items', part: 'full', needsToken: false },
    { route: '/users', part: null, needsToken: false },
  ]);
  // The line of a rule that named it goes with it.
  expect(store.access.rules.list()[0]?.routes).toStrictEqual([
    { route: null, part: null, policy: 'block', limits: [] },
    { route: '/items', part: null, policy: 'allow', limits: [] },
  ]);
});

test('a request counts once on every route its own depends on', async () => {
  const store = await openStore();
  ruleEveryone(store, [
    on(null, 'allow'),
    on('/items', TWO),
    on('/users', TWO),
  ]);
  const ask = await serveReport(store);

  const report = await ask('/report');

  expect(report.statusCode).toBe(200);
  expect(report.headers['x-ratelimit-remaining']).toBe('1');

  const statuses: number[] = [];
  for (const url of ['/items', '/items', '/users', '/users']) {
    // eslint-disable-next-line no-await-in-loop -- each request counts after the one before
    const { statusCode } = await ask(url);
    statuses.push(statusCode);
  }

  expect(statuses).toStrictEqual([200, 429, 200, 429]);
});

test('a limit reached on one of them refuses the request, which counts on none', async () => {
  const store = await openStore();
  ruleEveryone(store, [
    on(null, 'allow'),
    on('/items', ONE),
    on('/users', TWO),
  ]);
  const ask = await serveReport(store);
  await ask('/items');

  const report = await ask('/report');
  const users = await ask('/users');

  expect(report.statusCode).toBe(429);
  expect(report.json<{ message: string }>().message).toMatch(
    /^203\.0\.113\.5 sent more than 1 request every minute to \/items \(used by \/report\), so this request was not answered\./,
  );
  expect(users.headers['x-ratelimit-remaining']).toBe('1');
});

test('one of them refused refuses the request, kept under its own route', async () => {
  const store = await openStore();
  const rule = addRule(store, 'Lab', [ADDRESS], [on('/items', 'allow')]);
  const ask = await serveReport(store);

  const report = await ask('/report');

  expect(report.statusCode).toBe(403);
  expect(report.json<{ message: string }>().message).toContain(
    'Requests from 203.0.113.5 to /users (used by /report) are refused.',
  );

  await expect
    .poll(() => store.requests.page({ limit: 5 }).requests)
    .toMatchObject([
      { route: '/report', ruleId: rule.id, refusal: 'blocked', status: 403 },
    ]);
});

test('two parts of one route counted together count the request once', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, TWO)]);
  const ask = await serveReport(store, {
    '/report': [{ route: '/items' }, { route: '/items', part: 'full' }],
  });

  const report = await ask('/report');

  expect(report.headers['x-ratelimit-remaining']).toBe('1');
});

test('a dependence that would leave a route open stops the server', async () => {
  const store = await openStore();

  await expect(
    serveReport(store, { '/reports': [{ route: '/items' }] }),
  ).rejects.toThrow(
    '/reports depends on others, and is a route this scope does not have',
  );
  await expect(serveReport(store, { '/report': [] })).rejects.toThrow(
    '/report depends on no route, so nothing judges it',
  );
  await expect(
    serveReport(store, { '/report': [{ route: '/items', part: 'ful' }] }),
  ).rejects.toThrow(
    '/report depends on /items ful, which the rules cannot name',
  );
});

/**
 * A server of items, users, and a report made of both.
 * @param store - the store
 * @param dependsOn - what the report uses
 * @returns what asks it a page, from one address
 */
async function serveReport(
  store: MonitorStore,
  dependsOn: DependentRoutes = REPORT,
) {
  const fastify = Fastify({ trustProxy: true });
  onTestFinished(() => fastify.close());
  await fastify.register(async (scope) => {
    recordRequests(scope, { store, flushMs: 10 });
    guardAccess(scope, {
      store,
      dependsOn,
      parts: {
        name: 'mode',
        parts: [{ route: '/items', part: 'full' }],
        partOf: () => undefined,
      },
    });
    for (const url of ['/items', '/users', '/report']) {
      scope.get(url, async () => ({ ok: true }));
    }
  });
  await fastify.ready();
  return (url: string) =>
    fastify.inject({ url, headers: { 'x-forwarded-for': ADDRESS } });
}
