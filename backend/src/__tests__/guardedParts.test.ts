import type { FastifyRequest } from 'fastify';
import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import { checkAddress } from '../access/accessCounts.ts';
import { guardAccess } from '../access/guardAccess.ts';
import type { GuardedParts } from '../access/guardedParts.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';
import {
  addRule,
  addToken,
  bearer,
  everywhere,
  on,
  ruleEveryone,
} from './guardedServer.ts';

const ITEMS = '/items';
const FULL = '/items?mode=full';
const MINUTE = 60_000;
const PROPERTIES = { mode: { enum: ['quick', 'full'], default: 'quick' } };

test('a part of a route has its own rule, whether its parameter is in the query or in the body', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, 'allow'), on(FULL, 'block')]);
  const { ask } = await serveParts(store);

  const quick = await ask('GET');
  const full = await ask('GET', 'full');
  const quickBody = await ask('POST', 'quick');
  const fullBody = await ask('POST', 'full');

  expect([quick.statusCode, quickBody.statusCode]).toStrictEqual([200, 200]);
  expect([full.statusCode, fullBody.statusCode]).toStrictEqual([403, 403]);
  expect(full.json<{ message: string }>().message).toBe(
    '203.0.113.5 may not use /items?mode=full: only the addresses this service knows and the holders of a token may. To use this service more, ask its operator.',
  );
});

test('a part is counted apart from its route', async () => {
  const store = await openStore();
  ruleEveryone(store, everywhere([{ requests: 1, windowMs: MINUTE }]));
  const { ask } = await serveParts(store);

  const statuses: number[] = [];
  for (const mode of [undefined, 'full', undefined, 'full']) {
    // eslint-disable-next-line no-await-in-loop -- the limit counts them in order
    const response = await ask('GET', mode);
    statuses.push(response.statusCode);
  }

  expect(statuses).toStrictEqual([200, 200, 429, 429]);
});

test('a token opens the part it names, and only that one', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, 'block')]);
  const { token } = await addToken(store, 'Customer', [on(FULL, 'allow')]);
  const { ask } = await serveParts(store);

  const full = await ask('POST', 'full', bearer(token));
  const quick = await ask('POST', 'quick', bearer(token));

  expect([full.statusCode, quick.statusCode]).toStrictEqual([200, 403]);
});

test('a part that needs a token refuses the first request of any address without one', async () => {
  const store = await openStore();
  const network = addRule(store, 'Known', ['203.0.113.0/24'], 'allow');
  const { token } = await addToken(store, 'Customer', 'allow');
  const quickOnly = await addToken(store, 'Other', [on(ITEMS, 'allow')]);
  const { ask } = await serveParts(store, { needsToken: true });

  const known = await ask('GET', 'full');
  const unknown = await ask('POST', 'full', {
    'x-forwarded-for': '198.51.100.7',
  });
  const quick = await ask('GET', 'quick');
  const customer = await ask('GET', 'full', bearer(token));
  const other = await ask('GET', 'full', bearer(quickOnly.token));
  const wrong = await ask('GET', 'full', bearer('sat_unknown'));

  expect(known.statusCode).toBe(401);
  expect(known.headers['www-authenticate']).toBe('Bearer');
  expect(known.json()).toStrictEqual({
    statusCode: 401,
    error: 'Unauthorized',
    message:
      '/items?mode=full needs a token that opens it, sent as "Authorization: Bearer <token>". To use this service more, ask its operator.',
    refusal: 'unlisted',
  });
  expect([unknown.statusCode, quick.statusCode]).toStrictEqual([401, 200]);
  expect([customer.statusCode, other.statusCode]).toStrictEqual([200, 401]);
  expect(wrong.json()).toMatchObject({ refusal: 'tokenRefused' });

  const said = checkAddress(store, '203.0.113.5', Date.now());

  expect(
    said.routes.map(({ route, verdict, rule, reason }) => [
      route,
      verdict,
      rule?.id,
      reason,
    ]),
  ).toStrictEqual([
    [ITEMS, 'allow', network.id, '"Known" is served without limit.'],
    [FULL, 'block', network.id, 'This route needs a token.'],
  ]);
});

test('a rule that names a part opens it without a token', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, 'allow'), on(FULL, 'allow')]);
  const { ask } = await serveParts(store, { needsToken: true });

  const full = await ask('GET', 'full');

  expect(full.statusCode).toBe(200);
});

test('the operator sees the parts beside the routes, and each request with its part', async () => {
  const store = await openStore();
  const { ask, fastify } = await serveParts(store);
  await ask('GET');
  await ask('POST', 'full');
  const wrong = await ask('GET', 'other');
  await fastify.close();

  expect(store.access.routes()).toStrictEqual([ITEMS, FULL]);
  expect(wrong.statusCode).toBe(400);

  const routes = store.requests
    .page({})
    .requests.map(({ route, path, status }) => [route, path, status]);

  expect(routes).toStrictEqual([
    [ITEMS, ITEMS, 400],
    [FULL, ITEMS, 200],
    [ITEMS, ITEMS, 200],
  ]);
});

/**
 * A server whose `/items` is guarded apart when its `mode` is `full`.
 * @param store - the store
 * @param options - how the part is guarded
 * @returns the instance, and the means to ask it
 */
async function serveParts(
  store: MonitorStore,
  options: Pick<GuardedParts, 'needsToken'> = {},
) {
  const fastify = Fastify({ trustProxy: true });
  onTestFinished(() => fastify.close());
  recordRequests(fastify, { store, flushMs: 10 });
  guardAccess(fastify, { store, parts: { names: [FULL], partOf, ...options } });
  const schema = { type: 'object', properties: PROPERTIES };
  fastify.get(ITEMS, { schema: { querystring: schema } }, () => ({ ok: true }));
  fastify.post(ITEMS, { schema: { body: schema } }, () => ({ ok: true }));
  await fastify.ready();

  const ask = (
    method: 'GET' | 'POST',
    mode?: string,
    headers: Record<string, string> = {},
  ) =>
    fastify.inject({
      method,
      url: ITEMS,
      headers: { 'x-forwarded-for': '203.0.113.5', ...headers },
      [method === 'GET' ? 'query' : 'payload']: mode ? { mode } : {},
    });
  return { fastify, ask };
}

function partOf(request: FastifyRequest): string | undefined {
  const { mode } = (
    request.method === 'GET' ? request.query : request.body
  ) as {
    mode?: string;
  };
  return mode === 'full' ? FULL : undefined;
}
