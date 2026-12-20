import { expect, test } from 'vitest';

import type {
  AccessResponse,
  AccessRule,
  CreatedAccessRule,
} from '../types.ts';

import { openStore } from './fixtures.ts';
import {
  addRule,
  addToken,
  bearer,
  everywhere,
  from,
  on,
  ruleEveryone,
  serve,
} from './guardedServer.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ITEMS = '/api/items/:id';
const HEAVY = '/api/heavy';

test('a token is served more than its address, and counted apart', async () => {
  const store = await openStore();
  ruleEveryone(store, everywhere([{ requests: 1, windowMs: MINUTE }]));
  addRule(store, 'Bot', ['203.0.113.0/24'], 'block');
  const { token } = await addToken(
    store,
    'Lab',
    everywhere([
      { requests: 3, windowMs: HOUR },
      { requests: 100, windowMs: DAY },
    ]),
  );
  const fastify = await serve(store);
  const status = async (address: string, headers = {}) => {
    const response = await fastify.inject(from(address, headers));
    return response.statusCode;
  };

  await expect(status('192.0.2.1')).resolves.toBe(200);
  await expect(status('192.0.2.1')).resolves.toBe(429);

  const served = await fastify.inject(from('192.0.2.1', bearer(token)));

  expect(served.statusCode).toBe(200);
  expect(served.headers).toMatchObject({
    'x-ratelimit-limit': '3',
    'x-ratelimit-remaining': '2',
    'x-ratelimit-reset': '3600',
  });
  // The token decides alone, even from a blocked range.
  await expect(status('203.0.113.1')).resolves.toBe(403);
  await expect(status('203.0.113.1', bearer(token))).resolves.toBe(200);
  await expect(status('192.0.2.1', bearer(token))).resolves.toBe(200);

  const past = await fastify.inject(from('192.0.2.1', bearer(token)));

  expect(past.statusCode).toBe(429);
  expect(past.json()).toStrictEqual({
    statusCode: 429,
    error: 'Too Many Requests',
    message:
      'This token sent more than 3 requests every hour to /api/items/:id, so this request was not answered. Try again in 60 min. To use this service more, ask its operator.',
    refusal: 'limit',
  });
});

test('a token that is not known, has ended or is refused is answered 401', async () => {
  const store = await openStore();
  const ended = await addToken(store, 'Ended', 'allow', {
    expiresAt: Date.now() - 1,
  });
  const suspended = await addToken(store, 'Off', 'block');
  const fastify = await serve(store);

  for (const token of [ended.token, suspended.token, 'sat_unknown']) {
    // eslint-disable-next-line no-await-in-loop -- one request after the other
    const response = await fastify.inject(from('192.0.2.1', bearer(token)));

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.json()).toMatchObject({
      refusal: 'tokenRefused',
      message:
        'This token does not open /api/items/:id from 192.0.2.1: it is unknown, has ended, or is for other addresses or routes. To use this service more, ask its operator.',
    });
  }

  // A header meant for the host is not one of our tokens.
  const other = await fastify.inject(from('192.0.2.1', bearer('secret')));

  expect(other.statusCode).toBe(200);
});

test('a token may be for some addresses and some routes alone', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, 'allow'), on(HEAVY, 'block')]);
  const { token } = await addToken(
    store,
    'Partner',
    [on(HEAVY, [{ requests: 2, windowMs: DAY }])],
    { addresses: ['198.51.100.0/24'], limitScope: 'address' },
  );
  const fastify = await serve(store);
  const status = async (address: string, url?: string, sent = token) => {
    const response = await fastify.inject(from(address, bearer(sent), url));
    return response.statusCode;
  };

  const without = await fastify.inject(from('198.51.100.1', {}, HEAVY));

  expect(without.statusCode).toBe(403);
  expect(without.json()).toMatchObject({ refusal: 'unlisted' });

  await expect(status('198.51.100.1', HEAVY)).resolves.toBe(200);
  await expect(status('198.51.100.1', HEAVY)).resolves.toBe(200);
  await expect(status('198.51.100.1', HEAVY)).resolves.toBe(429);
  // Each address is counted alone.
  await expect(status('198.51.100.2', HEAVY)).resolves.toBe(200);
  // From elsewhere the token is refused, on every route.
  await expect(status('192.0.2.1', HEAVY)).resolves.toBe(401);
  await expect(status('192.0.2.1')).resolves.toBe(401);
  // A route the token does not cover follows the rule of its address.
  await expect(status('198.51.100.1')).resolves.toBe(200);
});

test('the routes create, change, count and remove a token', async () => {
  const store = await openStore();
  const fastify = await serve(store);
  const url = '/v1/monitor/access/rules';
  const created = await fastify.inject({
    method: 'POST',
    url,
    payload: {
      kind: 'token',
      label: 'Lab',
      routes: [on(ITEMS, [{ requests: 10, windowMs: DAY }])],
    },
  });
  const { token = '', ...rule } = created.json<CreatedAccessRule>();

  expect(created.statusCode).toBe(201);
  expect(created.headers['cache-control']).toBe('no-store');
  expect(token).toMatch(/^sat_[\w-]{43}$/);
  expect(rule).toMatchObject({
    id: 2,
    kind: 'token',
    hint: token.slice(-4),
    limitScope: 'rule',
    changedBy: 'alice',
  });

  await fastify.inject(from('192.0.2.1', bearer(token)));
  await fastify.inject(from('192.0.2.2', bearer(token)));

  await expect
    .poll(() => store.requests.page({ ruleId: 2 }).requests.length)
    .toBe(2);

  const answer = await fastify.inject('/v1/monitor/access');
  const access = answer.json<AccessResponse>();

  expect(answer.body).not.toContain(token);
  expect(access.settings.partName).toBeNull();
  expect(access.routes).toStrictEqual([
    { route: HEAVY, part: null, needsToken: false },
    { route: ITEMS, part: null, needsToken: false },
  ]);
  expect(access.rules[0]).toMatchObject({
    label: 'Lab',
    counts: { requests: 2, addresses: 2, blocked: 0 },
    usage: [{ route: ITEMS, part: null, requests: 10, windowMs: DAY, used: 2 }],
  });

  const stats = await fastify.inject('/v1/monitor/requests/stats?ruleId=2');

  expect(stats.json<{ totals: { requests: number } }>().totals.requests).toBe(
    2,
  );

  const changed = await fastify.inject({
    method: 'PUT',
    url: `${url}/2`,
    payload: { kind: 'token', label: 'Lab', routes: everywhere('block') },
  });

  expect(changed.json<AccessRule>()).toMatchObject({
    routes: [{ route: null, policy: 'block', limits: [] }],
    hint: rule.hint,
  });

  const suspended = await fastify.inject(from('192.0.2.1', bearer(token)));

  expect(suspended.statusCode).toBe(401);

  const removed = await fastify.inject({ method: 'DELETE', url: `${url}/2` });
  const again = await fastify.inject({ method: 'DELETE', url: `${url}/2` });

  expect([removed.statusCode, again.statusCode]).toStrictEqual([204, 404]);
});
