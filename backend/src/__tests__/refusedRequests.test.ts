import { expect, test } from 'vitest';

import type { RequestRow } from '../requests/requestStatements.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import type { RefusalsResponse } from '../types.ts';

import { openStore, requestRow } from './fixtures.ts';
import { addRule, from, serve } from './guardedServer.ts';

const HOUR = 3_600_000;
// 2026-09-21 00:00 UTC
const MIDNIGHT = 1_790_035_200_000;

function refusedRow(
  address: string,
  at: number,
  refusal: string | null,
): RequestRow {
  const access = refusal === 'limit' ? 'limited' : 'blocked';
  return requestRow({ address, at, refusal, access, status: 403 });
}

test('the refusals are counted by reason, by address and by hour', async () => {
  const store = await openStore();
  store.requests.insert([
    refusedRow('192.0.2.1', MIDNIGHT + HOUR, 'limit'),
    refusedRow('192.0.2.1', MIDNIGHT + HOUR + 1, 'limit'),
    refusedRow('192.0.2.1', MIDNIGHT + HOUR + 2, 'blocked'),
    refusedRow('192.0.2.1', MIDNIGHT + 2 * HOUR, 'limit'),
    refusedRow('192.0.2.2', MIDNIGHT + 2 * HOUR, 'unlisted'),
    requestRow({ address: '192.0.2.1', at: MIDNIGHT + 5 * HOUR }),
    requestRow({ address: '192.0.2.3', at: MIDNIGHT + HOUR }),
    refusedRow('192.0.2.9', MIDNIGHT + 4 * HOUR, 'blocked'),
  ]);
  const period = statsPeriod(
    { from: MIDNIGHT + HOUR, to: MIDNIGHT + 3 * HOUR },
    MIDNIGHT,
  );
  const refusals = store.requests.refused.read(period, () => 7);

  expect(refusals).toStrictEqual({
    from: MIDNIGHT + HOUR,
    to: MIDNIGHT + 3 * HOUR,
    bucket: 'hour',
    slots: [MIDNIGHT + HOUR, MIDNIGHT + 2 * HOUR],
    totals: { requests: 5, addresses: 2 },
    byRefusal: [
      { key: 'limit', requests: 3, counts: [2, 1] },
      { key: 'blocked', requests: 1, counts: [1, 0] },
      { key: 'unlisted', requests: 1, counts: [0, 1] },
    ],
    addresses: [
      {
        address: '192.0.2.1',
        ruleId: 7,
        refused: 4,
        byRefusal: { blocked: 1, limit: 3 },
        served: 1,
        busiestHour: 3,
        firstAt: MIDNIGHT + HOUR,
        lastAt: MIDNIGHT + 2 * HOUR,
      },
      {
        address: '192.0.2.2',
        ruleId: 7,
        refused: 1,
        byRefusal: { unlisted: 1 },
        served: 0,
        busiestHour: 1,
        firstAt: MIDNIGHT + 2 * HOUR,
        lastAt: MIDNIGHT + 2 * HOUR,
      },
    ],
    total: 2,
    offset: 0,
  });

  const one = store.requests.refused.read(period, () => null, {
    address: '192.0.2.2',
  });

  expect(one.totals).toStrictEqual({ requests: 1, addresses: 1 });
  expect(one.addresses).toHaveLength(1);
  expect(
    store.requests.refused.read(period, () => null, { limit: 1 }).addresses,
  ).toHaveLength(1);

  await store.requests.prune(MIDNIGHT + 48 * HOUR, { countsMs: HOUR });

  expect(store.requests.refused.read(period, () => null).totals).toStrictEqual({
    requests: 0,
    addresses: 0,
  });
});

test('the route answers the refusals of the guard', async () => {
  const store = await openStore();
  const bot = addRule(store, 'Bot', ['192.0.2.0/24'], 'block');
  const fastify = await serve(store);
  await fastify.inject(from('192.0.2.5'));
  await fastify.inject(from('::ffff:192.0.2.5'));
  await fastify.inject(from('198.51.100.5'));

  await expect.poll(() => store.requests.page({}).requests.length).toBe(3);

  const response = await fastify.inject(
    '/v1/monitor/requests/refused?address=::ffff:192.0.2.5',
  );
  const refusals = response.json<RefusalsResponse>();

  expect(refusals.slots).toHaveLength(25);
  expect(refusals.totals).toStrictEqual({ requests: 2, addresses: 1 });
  expect(refusals.addresses[0]).toMatchObject({
    address: '192.0.2.5',
    ruleId: bot.id,
    refused: 2,
    byRefusal: { blocked: 2 },
    served: 0,
  });
});

test('the routes search, order and page the addresses, and say what they cannot read', async () => {
  const store = await openStore();
  addRule(store, 'Bot', ['192.0.2.0/24'], 'block');
  const fastify = await serve(store);
  await fastify.inject(from('192.0.2.10'));
  await fastify.inject(from('192.0.2.9'));
  await fastify.inject(from('198.51.100.5'));

  await expect.poll(() => store.requests.page({}).requests.length).toBe(3);

  const refused = await fastify.inject(
    '/v1/monitor/requests/refused?q=bot%20why:blocked&sort=address&order=asc&limit=1',
  );

  expect(refused.json()).toMatchObject({
    totals: { requests: 2, addresses: 2 },
    addresses: [{ address: '192.0.2.9' }],
    total: 2,
    offset: 0,
  });

  const busiest = await fastify.inject(
    '/v1/monitor/requests/addresses?q=refused:0&sort=address',
  );

  expect(busiest.json()).toMatchObject({
    addresses: [{ address: '198.51.100.5', ruleId: null }],
    total: 1,
    offset: 0,
  });

  const mistaken = await fastify.inject(
    '/v1/monitor/requests/addresses?q=colour:red',
  );

  expect([mistaken.statusCode, mistaken.json<Error>().message]).toStrictEqual([
    400,
    'Field colour does not exist in the schema',
  ]);
});
