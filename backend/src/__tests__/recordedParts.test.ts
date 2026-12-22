import { expect, test } from 'vitest';

import { viewRules } from '../access/accessCounts.ts';
import { checkRule } from '../access/accessInput.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import type { RouteRuleInput } from '../types.ts';

import { openStore } from './fixtures.ts';
import { addRule, addToken, bearer, on } from './guardedServer.ts';
import { CLOSED, ITEMS, serveParts } from './partsServer.ts';

const MINUTE = 60_000;

test('the operator sees the parts beside the routes, and each request with its part', async () => {
  const store = await openStore();
  const limits = [{ requests: 9, windowMs: MINUTE }];
  const customer = addRule(
    store,
    'Customer',
    ['203.0.113.0/24'],
    [on(null, limits), on(ITEMS, limits, 'full')],
    { limitScope: 'rule' },
  );
  const { ask, fastify } = await serveParts(store, CLOSED);
  const line = { route: ITEMS, part: 'full' };
  const { token } = await addToken(store, 'Alice', customer, line);
  await ask('GET', undefined, bearer(token));
  await ask('POST', 'full', bearer(token));
  const wrong = await ask('GET', 'other');
  await fastify.close();

  expect(store.access.settings().partName).toBe('mode');
  expect(store.access.routes()).toStrictEqual([
    { route: ITEMS, part: null, needsToken: false },
    { route: ITEMS, part: 'full', needsToken: true },
    { route: ITEMS, part: 'quick', needsToken: false },
  ]);
  expect(wrong.statusCode).toBe(400);

  const now = Date.now();
  const used: Record<string, unknown[]> = {};
  for (const view of viewRules(store, now - MINUTE, now, now)) {
    used[view.label] = view.usage.map(({ route, part, used }) => [
      route,
      part,
      used,
    ]);
  }

  // The token is counted apart from its rule.
  expect(used).toStrictEqual({
    Alice: [[ITEMS, 'full', 1]],
    Customer: [[ITEMS, null, 1]],
    Everyone: [],
  });

  const asked = (query: { part?: string }) =>
    store.requests
      .page(query)
      .requests.map(({ route, part, status }) => [route, part, status]);

  expect(asked({})).toStrictEqual([
    [ITEMS, null, 400],
    [ITEMS, 'full', 200],
    [ITEMS, 'quick', 200],
  ]);
  expect(asked({ part: 'full' })).toStrictEqual([[ITEMS, 'full', 200]]);
  expect(asked({ part: '' })).toStrictEqual([[ITEMS, null, 400]]);

  const period = statsPeriod({ from: now - MINUTE, to: now }, now);
  const { byRoute } = store.requests.stats(period, ITEMS);

  expect(
    byRoute.map(({ key, part, requests }) => [key, part, requests]),
  ).toStrictEqual([
    ['/items', null, 1],
    ['/items full', 'full', 1],
    ['/items quick', 'quick', 1],
  ]);
  expect(store.requests.stats(period, ITEMS, 'full').totals.requests).toBe(1);
});

test('a rule names a part once, and with its route', () => {
  expect(checkToken([on(null, 'allow', 'full')])).toBe(
    '"full" is a part of a route: say of which one.',
  );
  expect(
    checkToken([on(ITEMS, 'allow', 'full'), on(ITEMS, 'block', 'full')]),
  ).toBe('/items full is there twice.');
  expect(
    checkToken([
      on(ITEMS, 'allow', 'full'),
      { route: ITEMS, policy: 'block' },
      on(null, 'allow'),
    ]),
  ).toMatchObject({
    routes: [
      { route: null, part: null, policy: 'allow' },
      { route: ITEMS, part: null, policy: 'block' },
      { route: ITEMS, part: 'full', policy: 'allow' },
    ],
  });
});

/**
 * A rule of addresses, checked.
 * @param routes - what it may do
 * @returns the rule, or what is wrong with it
 */
function checkToken(routes: RouteRuleInput[]) {
  return checkRule({
    kind: 'addresses',
    label: 'Lab',
    addresses: ['192.0.2.1'],
    routes,
  });
}
