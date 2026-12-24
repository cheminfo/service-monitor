import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, test } from 'vitest';

import type { RequestRow } from '../requests/requestStatements.ts';
import { MonitorStore } from '../store/MonitorStore.ts';
import type { UsageMonthResponse } from '../types.ts';
import { OTHER_KEY } from '../usageTypes.ts';

import { openStore, requestRow, temporaryFile } from './fixtures.ts';

const MINUTE = 60_000;
const DAY = 86_400_000;
// 10:00 UTC on 2026-09-22.
const AT = requestRow().at;
const SEPTEMBER = Date.UTC(2026, 8);
const OCTOBER = Date.UTC(2026, 9);

const ROWS: RequestRow[] = [
  requestRow({ part: 'full', bytes: 100, referrer: 'www.nmrium.org' }),
  requestRow({ at: AT + 10 * MINUTE, bytes: 50, userAgent: 'curl/8' }),
  requestRow({ at: AT + 41 * MINUTE, source: 'computed', status: 500 }),
  requestRow({ at: AT + 41 * MINUTE, address: '192.0.2.2' }),
  requestRow({
    at: AT + DAY,
    address: '192.0.2.2',
    access: 'limited',
    status: 429,
    source: '',
  }),
  requestRow({ at: OCTOBER + 5, durationMs: 30 }),
];

test('a month has its days, its visits, its addresses and its busiest values', async () => {
  const store = await openStore();
  store.requests.insert(ROWS.slice(0, 2));
  store.requests.insert(ROWS.slice(2));

  expect(store.requests.usage.months()).toStrictEqual([
    {
      start: OCTOBER,
      requests: 1,
      refused: 0,
      clientErrors: 0,
      serverErrors: 0,
      timed: 1,
      durationMs: 30,
      bytes: 0,
      lastAt: OCTOBER + 5,
      addresses: 1,
      visits: 1,
    },
    {
      start: SEPTEMBER,
      requests: 5,
      refused: 1,
      clientErrors: 1,
      serverErrors: 1,
      timed: 5,
      durationMs: 60,
      bytes: 150,
      lastAt: AT + DAY,
      addresses: 2,
      visits: 4,
    },
  ]);

  const usage = store.requests.usage.month(AT) as UsageMonthResponse;

  expect(
    usage.days.map((day) => [
      day.start,
      day.requests,
      day.addresses,
      day.visits,
    ]),
  ).toStrictEqual([
    [Date.UTC(2026, 8, 22), 4, 2, 3],
    [Date.UTC(2026, 8, 23), 1, 1, 1],
  ]);
  expect(countsOf(usage)).toStrictEqual({
    hours: [['10', 5]],
    routes: [
      ['/v1/items/:id', 4],
      ['/v1/items/:id full', 1],
    ],
    statuses: [
      ['200', 3],
      ['429', 1],
      ['500', 1],
    ],
    sources: [
      ['cache', 3],
      ['computed', 1],
    ],
    addresses: [
      ['192.0.2.1', 3],
      ['192.0.2.2', 2],
    ],
    agents: [
      ['', 4],
      ['curl/8', 1],
    ],
    referrers: [
      ['', 4],
      ['www.nmrium.org', 1],
    ],
  });
  expect(store.requests.usage.month(Date.UTC(2026, 7))).toBeNull();
});

test('the requests kept before the usage was are counted as the others', async () => {
  const path = temporaryFile();
  const rows: RequestRow[] = [];
  for (const row of ROWS) rows.push({ ...row, bytes: 0, referrer: '' });
  const first = await MonitorStore.open(path);
  first.requests.insert(rows);
  const months = first.requests.usage.months();
  const september = first.requests.usage.month(AT);
  first.close();

  const database = new DatabaseSync(path);
  database.exec(
    readFileSync(
      join(import.meta.dirname, '../store/migrations/002.undo.sql'),
      'utf8',
    ),
  );
  database.exec('DELETE FROM service_monitor_schema WHERE version = 2');
  database.close();
  const second = await MonitorStore.open(path);

  expect(second.requests.usage.months()).toStrictEqual(months);
  expect(second.requests.usage.month(AT)).toStrictEqual({
    ...september,
    referrers: [],
  });

  second.requests.insert([requestRow({ at: OCTOBER + 10 })]);

  expect(second.requests.usage.months()[0]).toMatchObject({
    requests: 2,
    addresses: 1,
    visits: 1,
  });

  second.close();
});

test('the usage outlives the requests, and a month that ended keeps its hundred busiest addresses', async () => {
  const store = await openStore();
  const rows: RequestRow[] = [];
  for (let index = 0; index < 130; index++) {
    const address = `198.51.100.${index}`;
    rows.push(requestRow({ address }));
    if (index < 100) rows.push(requestRow({ address }));
  }
  store.requests.insert(rows);

  await store.requests.prune(OCTOBER + DAY / 2);

  expect(store.requests.usage.month(AT)?.addresses).toHaveLength(101);
  expect(store.requests.usage.month(AT)?.addresses.at(-1)?.key).not.toBe(
    OTHER_KEY,
  );

  await store.requests.prune(AT + 100 * DAY);
  await store.requests.prune(AT + 100 * DAY);

  expect(store.requests.page({}).requests).toStrictEqual([]);

  const usage = store.requests.usage.month(AT) as UsageMonthResponse;

  expect(usage.month).toMatchObject({ requests: 230, addresses: 130 });
  expect(usage.addresses).toHaveLength(101);
  expect(usage.addresses[0]?.requests).toBe(2);
  expect(usage.addresses.at(-1)).toMatchObject({
    key: OTHER_KEY,
    requests: 30,
    durationMs: 360,
  });
});

/**
 * The key and the requests of every group of a month.
 * @param usage - the month
 * @returns them, by list
 */
function countsOf(usage: UsageMonthResponse) {
  const { month, days, ...lists } = usage;
  const counts: Record<string, Array<[string, number]>> = {};
  for (const [name, groups] of Object.entries(lists)) {
    counts[name] = [];
    for (const { key, requests } of groups) counts[name].push([key, requests]);
  }
  return counts;
}
