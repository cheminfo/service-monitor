import { expect, test } from 'vitest';

import type { AccessResponse, AddressCheckResponse } from '../types.ts';

import { openStore } from './fixtures.ts';
import {
  addRule,
  everywhere,
  from,
  on,
  ruleEveryone,
  serve,
} from './guardedServer.ts';

const MINUTE = 60_000;
const ITEMS = '/api/items/:id';
const HEAVY = '/api/heavy';

test('a blocked range is refused, a limited one past its limit', async () => {
  const store = await openStore();
  addRule(store, 'Scanner', ['192.0.2.0/24'], 'block');
  addRule(
    store,
    'Lab',
    ['198.51.100.0/24'],
    everywhere([{ requests: 2, windowMs: MINUTE }]),
    { limitScope: 'rule' },
  );
  const fastify = await serve(store);

  const blocked = await fastify.inject(from('192.0.2.7'));

  expect(blocked.statusCode).toBe(403);
  expect(blocked.json<{ message: string }>().message).toBe(
    'Requests from 192.0.2.7 to /api/items/:id are refused. To use this service more, ask its operator.',
  );

  const statuses: number[] = [];
  for (const address of ['198.51.100.1', '198.51.100.2', '198.51.100.3']) {
    // eslint-disable-next-line no-await-in-loop -- the limit counts them in order
    const response = await fastify.inject(from(address));
    statuses.push(response.statusCode);
  }

  expect(statuses).toStrictEqual([200, 200, 429]);

  const limited = await fastify.inject(from('198.51.100.4'));

  expect(limited.headers['retry-after']).toBe('60');
  expect(limited.json<{ message: string }>().message).toBe(
    'The network of 198.51.100.4 sent more than 2 requests every minute to /api/items/:id, so this request was not answered. Try again in 60 s. To use this service more, ask its operator.',
  );

  const operator = await fastify.inject(
    from('192.0.2.7', { 'x-operator': 'yes' }),
  );

  expect(operator.statusCode).toBe(200);
});

test('each route has its own limits, and is counted alone', async () => {
  const store = await openStore();
  ruleEveryone(store, [
    on(null, [{ requests: 2, windowMs: 5 * MINUTE }]),
    on(HEAVY, [{ requests: 1, windowMs: 5 * MINUTE }]),
  ]);
  const fastify = await serve(store);
  const status = async (url?: string) => {
    const response = await fastify.inject(from('203.0.113.5', {}, url));
    return response.statusCode;
  };

  await expect(status(HEAVY)).resolves.toBe(200);
  await expect(status(HEAVY)).resolves.toBe(429);
  await expect(status()).resolves.toBe(200);
  await expect(status()).resolves.toBe(200);
  await expect(status()).resolves.toBe(429);

  const answer = await fastify.inject(
    '/v1/monitor/access/decision?address=::ffff:203.0.113.5',
  );
  const { address, routes } = answer.json<AddressCheckResponse>();

  expect(address).toBe('203.0.113.5');
  expect(routes).toMatchObject([
    { route: HEAVY, verdict: 'limit', usage: [{ requests: 1, used: 1 }] },
    { route: ITEMS, verdict: 'limit', usage: [{ requests: 2, used: 2 }] },
  ]);
});

test('every request is recorded with its rule, its access and its source', async () => {
  const store = await openStore();
  const everyone = store.access.rules.list()[0]?.id;
  const scanner = addRule(store, 'Scanner', ['192.0.2.0/24'], 'block');
  const fastify = await serve(store);
  await fastify.inject(from('203.0.113.5', { 'user-agent': 'curl/8.0' }));
  await fastify.inject(from('192.0.2.9'));
  await fastify.close();

  const { requests } = store.requests.page({});

  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({
    id: 2,
    route: ITEMS,
    path: '/api/items/7',
    status: 403,
    address: '192.0.2.9',
    ruleId: scanner.id,
    access: 'blocked',
    refusal: 'blocked',
    source: null,
    detail: null,
  });
  expect(requests[1]).toMatchObject({
    id: 1,
    method: 'GET',
    status: 200,
    address: '203.0.113.5',
    ruleId: everyone,
    access: 'allowed',
    refusal: null,
    source: 'cache',
    detail: { took: 3 },
    userAgent: 'curl/8.0',
  });
});

test('the monitor routes read the requests and change the rules', async () => {
  const store = await openStore();
  const fastify = await serve(store);
  const url = '/v1/monitor/access/rules';
  const post = (payload: object) =>
    fastify.inject({ method: 'POST', url, payload });
  const partner = {
    kind: 'addresses',
    label: 'Partner',
    addresses: ['203.0.113.9/24'],
    routes: everywhere('allow'),
  };

  const created = await post(partner);

  expect(created.statusCode).toBe(201);
  expect(created.json()).toMatchObject({
    id: 2,
    addresses: ['203.0.113.0/24'],
    changedBy: 'alice',
  });
  expect(created.json()).not.toHaveProperty('token');

  const duplicate = await post({ ...partner, label: 'Again' });
  const secondEveryone = await post({ ...partner, kind: 'everyone' });
  const wrong = await post({ ...partner, addresses: ['300.1.2.3'] });

  expect(duplicate.statusCode).toBe(409);
  expect(secondEveryone.statusCode).toBe(409);
  expect(wrong.statusCode).toBe(400);

  await fastify.inject(from('203.0.113.5'));
  await fastify.inject(from('203.0.113.5'));
  await fastify.inject(from('192.0.2.1'));

  await expect.poll(() => store.requests.page({}).requests.length).toBe(3);

  const accessResponse = await fastify.inject('/v1/monitor/access');
  const access = accessResponse.json<AccessResponse>();

  expect(access.rules[0]).toMatchObject({
    kind: 'everyone',
    counts: { requests: 1 },
  });
  expect(access.rules[1]?.counts).toMatchObject({
    requests: 2,
    addresses: 1,
    blocked: 0,
  });

  const addresses = await fastify.inject('/v1/monitor/requests/addresses');

  expect(addresses.json<{ addresses: unknown[] }>().addresses).toMatchObject([
    { address: '203.0.113.5', ruleId: 2 },
    { address: '192.0.2.1', ruleId: null },
  ]);

  const everyone = await fastify.inject({
    method: 'PUT',
    url: `${url}/1`,
    payload: { kind: 'everyone', routes: everywhere('block') },
  });

  expect(everyone.json()).toMatchObject({ id: 1, changedBy: 'alice' });

  const removed = await fastify.inject({ method: 'DELETE', url: `${url}/2` });
  const kept = await fastify.inject({ method: 'DELETE', url: `${url}/1` });
  const missing = await fastify.inject({
    method: 'PUT',
    url: `${url}/2`,
    payload: partner,
  });

  expect(removed.statusCode).toBe(204);
  expect(kept.statusCode).toBe(404);
  expect(missing.statusCode).toBe(404);

  const unlisted = await fastify.inject(from('203.0.113.5'));

  expect(unlisted.statusCode).toBe(403);
  expect(unlisted.json<{ message: string }>().message).toBe(
    '203.0.113.5 may not use /api/items/:id: only the addresses this service knows and the holders of a token may. To use this service more, ask its operator.',
  );
});

test('a refused client is told what the operator wrote, else the host', async () => {
  const store = await openStore();
  addRule(store, 'Bot', ['192.0.2.0/24'], 'block');
  const contact = 'Ask for more access: https://www.example.org/contact';
  const fastify = await serve(store, { refusalMessage: contact });
  const told = async () => {
    const response = await fastify.inject(from('192.0.2.1'));
    return response.json<{ message: string }>().message;
  };

  await expect(told()).resolves.toBe(
    `Requests from 192.0.2.1 to /api/items/:id are refused. ${contact}`,
  );

  const settings = await fastify.inject({
    method: 'PUT',
    url: '/v1/monitor/access/settings',
    payload: { refusalMessage: ' Write to us. ' },
  });

  expect(settings.json()).toMatchObject({
    refusalMessage: 'Write to us.',
    defaultRefusalMessage: contact,
    changedBy: 'alice',
  });
  await expect(told()).resolves.toBe(
    'Requests from 192.0.2.1 to /api/items/:id are refused. Write to us.',
  );
});
