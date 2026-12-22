import { expect, test } from 'vitest';

import type { RouteRuleInput } from '../types.ts';

import { openStore } from './fixtures.ts';
import {
  FULL,
  addRule,
  addToken,
  bearer,
  checked,
  from,
  on,
  serve,
  withToken,
} from './guardedServer.ts';

const MINUTE = 60_000;
const ITEMS = '/api/items/:id';
const LIMITS = [{ requests: 2, windowMs: MINUTE }];
const HELD: RouteRuleInput = withToken(on(ITEMS, LIMITS, 'full'));

test('a line for token holders has limits of its own, and refuses the others', async () => {
  const store = await openStore();
  const lab = addRule(
    store,
    'Lab',
    ['203.0.113.0/24'],
    [on(ITEMS, 'allow'), HELD],
  );
  const fastify = await serve(store, { parts: FULL });
  const alice = await addToken(store, 'Alice', lab);
  const bob = await addToken(store, 'Bob', lab);
  const ask = async (token?: string, url?: string) => {
    const headers = token === undefined ? {} : bearer(token);
    const answer = await fastify.inject(from('203.0.113.1', headers, url));
    return [answer.statusCode, answer.headers['x-ratelimit-remaining']];
  };

  await expect(ask()).resolves.toStrictEqual([401, undefined]);
  await expect(ask(alice.token)).resolves.toStrictEqual([200, '1']);
  await expect(ask(alice.token)).resolves.toStrictEqual([200, '0']);
  await expect(ask(alice.token)).resolves.toStrictEqual([429, undefined]);
  // Each token is counted alone, and the rest of the route is not limited.
  await expect(ask(bob.token)).resolves.toStrictEqual([200, '1']);
  await expect(ask(undefined, '/api/items/7')).resolves.toStrictEqual([
    200,
    undefined,
  ]);
});

test('a token opens the line that needs it alone, when the rule refuses the route', async () => {
  const store = await openStore();
  const lab = addRule(store, 'Lab', ['203.0.113.0/24'], [HELD]);
  const fastify = await serve(store, { parts: FULL });
  const { token } = await addToken(store, 'Alice', lab);
  const statusOf = async (headers: Record<string, string>, url?: string) => {
    const answer = await fastify.inject(from('203.0.113.1', headers, url));
    return answer.statusCode;
  };

  await expect(statusOf(bearer(token))).resolves.toBe(200);
  await expect(statusOf({})).resolves.toBe(401);
  await expect(statusOf({}, '/api/items/7')).resolves.toBe(403);
});

test('a line keeps what it says, and leaves null what it takes from the line above', () => {
  const { routes } = checked({
    kind: 'everyone',
    routes: [
      HELD,
      withToken({ route: ITEMS, part: null }),
      { route: ITEMS, part: 'quick', policy: null, needsToken: null },
      { ...on(ITEMS, 'allow', 'slow'), needsToken: false },
    ],
  });
  const closed = checked({
    kind: 'everyone',
    routes: [withToken({ route: null })],
  });

  // "quick" says nothing, so it is dropped.
  expect(routes).toStrictEqual([
    { route: null, part: null, policy: 'block', limits: [], needsToken: false },
    { route: ITEMS, part: null, policy: null, limits: [], needsToken: true },
    {
      route: ITEMS,
      part: 'full',
      policy: 'limit',
      limits: LIMITS,
      needsToken: true,
    },
    {
      route: ITEMS,
      part: 'slow',
      policy: 'allow',
      limits: [],
      needsToken: false,
    },
  ]);
  expect(closed.routes).toStrictEqual([
    { route: null, part: null, policy: 'block', limits: [], needsToken: true },
  ]);
});
