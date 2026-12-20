import { expect, test } from 'vitest';

import { viewRules } from '../access/accessCounts.ts';
import { checkRule } from '../access/accessInput.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import type { RouteRuleInput } from '../types.ts';

import { openStore } from './fixtures.ts';
import { addToken, bearer, on } from './guardedServer.ts';
import { CLOSED, ITEMS, serveParts } from './partsServer.ts';

const MINUTE = 60_000;

test('the operator sees the parts beside the routes, and each request with its part', async () => {
  const store = await openStore();
  const limits = [{ requests: 9, windowMs: MINUTE }];
  const { token, rule } = await addToken(store, 'Customer', [
    on(null, limits),
    on(ITEMS, limits, 'full'),
  ]);
  const { ask, fastify } = await serveParts(store, CLOSED);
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
  const view = viewRules(store, now - MINUTE, now, now).find(
    (one) => one.id === rule.id,
  );

  expect(
    view?.usage.map(({ route, part, used }) => [route, part, used]),
  ).toStrictEqual([
    [ITEMS, null, 1],
    [ITEMS, 'full', 1],
  ]);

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
 * The rule of a token, checked.
 * @param routes - what it may do
 * @returns the rule, or what is wrong with it
 */
function checkToken(routes: RouteRuleInput[]) {
  return checkRule({ kind: 'token', label: 'Lab', routes });
}
