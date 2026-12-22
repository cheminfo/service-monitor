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
} from './guardedServer.ts';

const MINUTE = 60_000;
const ITEMS = '/api/items/:id';
const HELD: RouteRuleInput = {
  ...on(ITEMS, [{ requests: 2, windowMs: MINUTE }], 'full'),
  tokenOnly: true,
};

test('a part has limits of its own for token holders, and stays closed to the others', async () => {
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

test('a token opens its part alone, when the rule refuses the route', async () => {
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

test('only a line that allows something on a part is for token holders', () => {
  const { routes } = checked({
    kind: 'everyone',
    routes: [
      HELD,
      { ...on(ITEMS, 'allow'), tokenOnly: true },
      { ...on(ITEMS, 'block', 'quick'), tokenOnly: true },
      { ...on(ITEMS, 'allow', 'slow'), tokenOnly: false },
    ],
  });
  const forTokens: Array<string | null> = [];
  for (const { part, tokenOnly } of routes) if (tokenOnly) forTokens.push(part);

  expect(routes).toHaveLength(5);
  expect(forTokens).toStrictEqual(['full']);
});
