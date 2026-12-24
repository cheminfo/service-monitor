import { expect, test } from 'vitest';

import { statsPeriod } from '../requests/requestStatistics.ts';

import { openStore, requestRow } from './fixtures.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// 2026-09-21 00:00 UTC
const MIDNIGHT = 1_790_035_200_000;

test('a page of requests is read the newest first, by filter', async () => {
  const store = await openStore();
  store.requests.insert([
    requestRow({ detail: '{"algorithm":"hose"}' }),
    requestRow({ source: '', status: 404, address: '192.0.2.2' }),
    requestRow({ access: 'blocked', status: 403, source: '' }),
    requestRow({ source: 'remote', status: 502 }),
  ]);
  const ids = (query: Parameters<typeof store.requests.page>[0]) =>
    store.requests.page(query).requests.map((request) => request.id);

  expect(ids({})).toStrictEqual([4, 3, 2, 1]);
  expect(ids({ address: '192.0.2.2' })).toStrictEqual([2]);
  expect(ids({ source: '' })).toStrictEqual([3, 2]);
  expect(ids({ access: 'blocked' })).toStrictEqual([3]);
  expect(ids({ failed: 'client' })).toStrictEqual([3, 2]);
  expect(ids({ failed: 'server' })).toStrictEqual([4]);
  expect(store.requests.page({ limit: 2 }).nextBefore).toBe(3);
  expect(store.requests.page({ before: 2 }).requests[0]).toStrictEqual({
    id: 1,
    at: MIDNIGHT + 10 * HOUR,
    durationMs: 12,
    method: 'GET',
    route: '/v1/items/:id',
    part: null,
    path: '/v1/items/7',
    status: 200,
    address: '192.0.2.1',
    ruleId: null,
    rule: null,
    access: 'allowed',
    refusal: null,
    source: 'cache',
    detail: { algorithm: 'hose' },
    userAgent: null,
  });
});

test('the statistics are read from the counts, by the hour or the day', async () => {
  const store = await openStore();
  store.requests.insert([
    requestRow({ durationMs: 10 }),
    requestRow({ at: MIDNIGHT + 10 * HOUR + 5, durationMs: 30 }),
    requestRow({ at: MIDNIGHT + 11 * HOUR, source: 'remote', status: 502 }),
    requestRow({ at: MIDNIGHT + 11 * HOUR, access: 'limited', status: 429 }),
    requestRow({ at: MIDNIGHT + DAY + HOUR, route: '/v1/other' }),
  ]);

  const hourly = store.requests.stats(
    statsPeriod(
      { from: MIDNIGHT + 9 * HOUR, to: MIDNIGHT + 12 * HOUR },
      MIDNIGHT,
    ),
  );

  expect(hourly.bucket).toBe('hour');
  expect(hourly.slots).toHaveLength(3);
  expect(hourly.totals).toStrictEqual({
    requests: 4,
    clientErrors: 1,
    serverErrors: 1,
    durationMs: 64,
  });
  expect(hourly.bySource).toStrictEqual([
    {
      key: 'cache',
      requests: 2,
      clientErrors: 0,
      serverErrors: 0,
      durationMs: 40,
      counts: [0, 2, 0],
    },
    {
      key: 'remote',
      requests: 1,
      clientErrors: 0,
      serverErrors: 1,
      durationMs: 12,
      counts: [0, 0, 1],
    },
  ]);
  expect(hourly.byAccess.map(({ key, counts }) => [key, counts])).toStrictEqual(
    [
      ['allowed', [0, 2, 1]],
      ['limited', [0, 0, 1]],
    ],
  );

  expect(
    hourly.byRoute.map(({ key, answered }) => [key, answered]),
  ).toStrictEqual([['/v1/items/:id', { cache: 2, remote: 1 }]]);

  const daily = store.requests.stats(
    statsPeriod(
      { from: MIDNIGHT, to: MIDNIGHT + 2 * DAY, bucket: 'day' },
      MIDNIGHT,
    ),
    '/v1/other',
  );

  expect(daily.slots).toStrictEqual([MIDNIGHT, MIDNIGHT + DAY]);
  expect(
    daily.byRoute.map(({ key, requests }) => [key, requests]),
  ).toStrictEqual([['/v1/other', 1]]);
  expect(daily.bySource[0]?.counts).toStrictEqual([0, 1]);
});

test('the busiest addresses are summed over the days of a period', async () => {
  const store = await openStore();
  store.requests.insert([
    requestRow({ address: '192.0.2.1' }),
    requestRow({ address: '192.0.2.2', at: MIDNIGHT + DAY }),
    requestRow({ address: '192.0.2.2', access: 'blocked', status: 403 }),
    requestRow({ address: '192.0.2.2', access: 'limited', status: 429 }),
  ]);

  expect(
    store.requests.addressTotals(MIDNIGHT, MIDNIGHT + 2 * DAY, 1),
  ).toStrictEqual([
    {
      address: '192.0.2.2',
      requests: 3,
      clientErrors: 2,
      serverErrors: 0,
      durationMs: 36,
      blocked: 1,
      limited: 1,
      lastAt: MIDNIGHT + DAY,
    },
  ]);
});

test('requests past their retention are deleted, their counts when asked to', async () => {
  const store = await openStore();
  store.requests.insert([
    requestRow({ at: MIDNIGHT - 100 * DAY }),
    requestRow({ at: MIDNIGHT - DAY }),
    requestRow({ at: MIDNIGHT }),
  ]);

  await expect(store.requests.prune(MIDNIGHT)).resolves.toBe(1);
  expect(store.requests.page({}).requests).toHaveLength(2);
  expect(
    store.requests.stats(
      statsPeriod({ from: MIDNIGHT - 101 * DAY, to: MIDNIGHT }, MIDNIGHT),
    ).totals.requests,
  ).toBe(2);

  await expect(
    store.requests.prune(MIDNIGHT, { maxRequests: 1, countsMs: 10 * DAY }),
  ).resolves.toBe(1);
  expect(
    store.requests.stats(
      statsPeriod({ from: MIDNIGHT - 101 * DAY, to: MIDNIGHT }, MIDNIGHT),
    ).totals.requests,
  ).toBe(1);
});

test('the counts are kept for good, whatever the requests become', async () => {
  const store = await openStore();
  store.requests.insert([requestRow({ at: MIDNIGHT })]);
  const later = MIDNIGHT + 3000 * DAY;

  await expect(store.requests.prune(later)).resolves.toBe(1);

  const period = statsPeriod({ from: MIDNIGHT, to: MIDNIGHT + DAY }, later);

  expect(store.requests.stats(period).totals.requests).toBe(1);
  expect(store.requests.addressTotals(MIDNIGHT, MIDNIGHT + DAY)).toHaveLength(
    1,
  );
});
