import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import { recordRequests } from '../requests/recordRequests.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import { monthOf } from '../usage/foldUsage.ts';

import { openStore, requestRow } from './fixtures.ts';

const DAY = 86_400_000;
const NOW = Date.now();

test('a new store is filled from the files of the log, and only once', async () => {
  const store = await openStore();
  const logs = temporaryLogs();
  await logs.archive(NOW - 500 * DAY, [line(NOW - 500 * DAY, '192.0.2.1')]);
  await logs.archive(NOW - 200 * DAY, [
    line(NOW - 200 * DAY, '192.0.2.1'),
    line(NOW - 200 * DAY, '192.0.2.2', '/item/7?x=1', 429),
  ]);
  logs.write(`access_log.${dayOf(NOW - 3 * DAY)}`, [
    line(NOW - 3 * DAY, '192.0.2.1', '/item/8', 403),
    line(NOW - 3 * DAY, '192.0.2.1', '/unknown', 404),
    'not a line',
  ]);
  logs.write('access_log', [
    line(NOW - DAY, '192.0.2.3'),
    line(NOW + DAY, '192.0.2.3'),
  ]);

  await start(store, logs.directory);

  const { requests } = store.requests.page({});
  const kept = requests.map(({ id, route, path, status, access }) => ({
    id,
    route,
    path,
    status,
    access,
  }));

  expect(kept).toStrictEqual([
    {
      id: expect.any(Number),
      route: '/hello',
      path: '/hello',
      status: 200,
      access: 'allowed',
    },
    {
      id: expect.any(Number),
      route: '/item/:id',
      path: '/item/8',
      status: 403,
      access: 'blocked',
    },
  ]);
  expect(requests[0]?.id).toBeLessThanOrEqual(0);
  expect(countUsage(store)).toBe(5);
  expect(countedByHour(store)).toBe(4);
  expect(countedByHour(store, NOW - 400 * DAY)).toBe(1);
  expect(usageOf(store, NOW - 200 * DAY)).toMatchObject({
    requests: 2,
    refused: 1,
    timed: 0,
    addresses: 2,
    bytes: 14,
  });

  await start(store, logs.directory);

  expect(countUsage(store)).toBe(5);
});

test('a reading cut short goes on where it stopped', async () => {
  const store = await openStore();
  const logs = temporaryLogs();
  const lines: string[] = [];
  for (let i = 0; i < 1800; i++) lines.push(line(NOW - 2 * DAY, '192.0.2.1'));
  await logs.archive(NOW - 2 * DAY, lines);

  const stopped = await listen(store, logs.directory);

  await expect
    .poll(() => countUsage(store), { interval: 1 })
    .toBeGreaterThan(0);

  await stopped.close();
  const before = countUsage(store);
  await start(store, logs.directory);

  expect(before).toBeLessThan(1800);
  expect(countUsage(store)).toBe(1800);
  expect(countedByHour(store)).toBe(1800);
});

test('the requests recorded meanwhile are counted once, and their address too', async () => {
  const store = await openStore();
  const logs = temporaryLogs();
  const at = Math.floor(performance.timeOrigin);
  logs.write('access_log', [
    line(at - 5000, '192.0.2.1'),
    line(at + 1000, '192.0.2.1'),
  ]);
  store.requests.insert([requestRow({ at: at + 1000, address: '192.0.2.1' })]);

  await start(store, logs.directory);

  expect(countUsage(store)).toBe(2);
  expect(usageOf(store, at)?.addresses).toBe(1);
  // The line left out has its id kept: the ids only have to be below.
  expect(store.requests.page({}).requests.map(({ id }) => id)).toStrictEqual([
    1, -1,
  ]);
});

test('a store that has its requests does not read them again', async () => {
  const store = await openStore();
  const logs = temporaryLogs();
  store.requests.insert([requestRow({ at: NOW - 5 * DAY })]);
  logs.write('access_log', [
    line(NOW - 6 * DAY, '192.0.2.1'),
    line(NOW - 5 * DAY, '192.0.2.1'),
    line(NOW - 4 * DAY, '192.0.2.1'),
  ]);

  await start(store, logs.directory);

  expect(countUsage(store)).toBe(2);
});

test('a damaged archive is read as far as it can be, then the others', async () => {
  const store = await openStore();
  const logs = temporaryLogs();
  logs.write(`access_log.${dayOf(NOW - 3 * DAY)}.gz`, ['not an archive']);
  await logs.archive(NOW - 2 * DAY, [line(NOW - 2 * DAY, '192.0.2.1')]);

  await start(store, logs.directory);

  expect(countUsage(store)).toBe(1);
});

test('no folder of logs is an empty one', async () => {
  const store = await openStore();
  await start(store, join(temporaryLogs().directory, 'missing'));

  expect(countUsage(store)).toBe(0);
});

async function listen(store: MonitorStore, logsDirectory: string) {
  const fastify = Fastify();
  await fastify.register(async (scope) => {
    recordRequests(scope, { store, logsDirectory });
    scope.get('/hello', async () => 'hello');
    scope.get('/item/:id', async () => 'item');
  });
  await fastify.ready();
  return fastify;
}

async function start(store: MonitorStore, logsDirectory: string) {
  const fastify = await listen(store, logsDirectory);

  // The reading is over once there is nothing left to begin.
  await expect
    .poll(() => store.requests.restore.begin(performance.timeOrigin))
    .toBeNull();

  await fastify.close();
}

function temporaryLogs() {
  const directory = mkdtempSync(join(tmpdir(), 'access-log-'));
  onTestFinished(() => rmSync(directory, { recursive: true }));
  mkdirSync(join(directory, 'http'));
  return {
    directory,
    write: (name: string, lines: string[]) =>
      writeFileSync(join(directory, 'http', name), `${lines.join('\n')}\n`),
    archive: async (at: number, lines: string[]) => {
      const plain = new Blob([`${lines.join('\n')}\n`]).stream();
      const archive = plain.pipeThrough(new CompressionStream('gzip'));
      writeFileSync(
        join(directory, 'http', `access_log.${dayOf(at)}.gz`),
        await new Response(archive).bytes(),
      );
    },
  };
}

function line(at: number, address: string, url = '/hello', status = 200) {
  const [, day, month, year, time] = new Date(at).toUTCString().split(' ');
  return `${address} - - [${day}/${month}/${year}:${time} +0000] "GET ${url} HTTP/1.1" ${status} 7 "-" "curl"`;
}

function dayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

function countUsage(store: MonitorStore): number {
  let requests = 0;
  for (const month of store.requests.usage.months()) requests += month.requests;
  return requests;
}

function usageOf(store: MonitorStore, at: number) {
  return store.requests.usage
    .months()
    .find(({ start: month }) => month === monthOf(at));
}

function countedByHour(store: MonitorStore, to = NOW): number {
  const period = statsPeriod({ from: to - 390 * DAY, to }, NOW);
  return store.requests.stats(period).totals.requests;
}
