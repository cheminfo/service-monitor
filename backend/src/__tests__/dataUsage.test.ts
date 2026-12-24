import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { expect, onTestFinished, test, vi } from 'vitest';

import { measureDataUsage, readDataUsage } from '../host/dataUsage.ts';

/**
 * A data directory holding files of the sizes given.
 * @param files - the size of each file, by path
 * @returns its path
 */
function dataDirectory(files: Record<string, number>): string {
  const directory = mkdtempSync(join(tmpdir(), 'data-usage-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  for (const [path, size] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), Buffer.alloc(size));
  }
  return directory;
}

test('the databases are measured with their write-ahead log, and the logs from their first day', async () => {
  const directory = dataDirectory({
    'model.bin': 1000,
    'sqlite/db.sqlite': 100,
    'sqlite/db.sqlite-shm': 20,
    'sqlite/db.sqlite-wal': 30,
    'sqlite/monitor.sqlite': 400,
    'sqlite/monitor.sqlite.before': 7,
    'logs/http/access_log': 5,
    'logs/service/service_log': 6,
    'logs/http/access_log.2026-11-30.gz': 3,
    'logs/http/error_log.2026-12-01.gz': 2,
  });
  const last = new Date(Date.UTC(2026, 11, 24, 8, 30));
  utimesSync(join(directory, 'logs/service/service_log'), last, last);
  const earlier = new Date(Date.UTC(2026, 11, 2));
  utimesSync(join(directory, 'logs/http/access_log'), last, last);
  utimesSync(
    join(directory, 'logs/http/access_log.2026-11-30.gz'),
    earlier,
    earlier,
  );
  utimesSync(
    join(directory, 'logs/http/error_log.2026-12-01.gz'),
    earlier,
    earlier,
  );
  symlinkSync(join(directory, 'model.bin'), join(directory, 'link.bin'));

  const { measuredAt, ...usage } = await measureDataUsage(directory);

  expect(Math.abs(Date.now() - measuredAt)).toBeLessThan(5000);
  expect(usage).toStrictEqual({
    size: 1573,
    files: 10,
    databases: [
      { path: 'sqlite/monitor.sqlite', size: 400 },
      { path: 'sqlite/db.sqlite', size: 150 },
    ],
    logs: [
      {
        folder: 'http',
        size: 10,
        files: 3,
        firstDay: '2026-11-30',
        lastAt: last.getTime(),
      },
      {
        folder: 'service',
        size: 6,
        files: 1,
        firstDay: '2026-12-24',
        lastAt: last.getTime(),
      },
    ],
  });
});

test('a log without a day in its name counts for the day it was written', async () => {
  const directory = dataDirectory({ 'logs/access_log': 5 });
  const written = new Date(Date.UTC(2026, 11, 24, 23, 59));
  utimesSync(join(directory, 'logs/access_log'), written, written);

  const { logs } = await measureDataUsage(directory);

  expect(logs[0]).toStrictEqual({
    folder: '',
    size: 5,
    files: 1,
    firstDay: '2026-12-24',
    lastAt: written.getTime(),
  });
});

test('a directory that is not made yet holds nothing', async () => {
  const usage = await measureDataUsage(join(tmpdir(), 'no-such-directory'));

  expect(usage).toStrictEqual({
    measuredAt: usage.measuredAt,
    size: 0,
    files: 0,
    databases: [],
    logs: [],
  });
});

test('a measurement is kept a minute, then replaced behind the reading that finds it old', async () => {
  const directory = dataDirectory({ 'a.bin': 10 });
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  onTestFinished(() => {
    clock.mockRestore();
  });
  const sizeRead = async () => {
    const usage = await readDataUsage(directory);
    return usage?.size;
  };

  await expect(sizeRead()).resolves.toBe(10);

  writeFileSync(join(directory, 'b.bin'), Buffer.alloc(5));
  clock.mockReturnValue(now + 59_000);

  await expect(sizeRead()).resolves.toBe(10);

  clock.mockReturnValue(now + 61_000);

  await expect(sizeRead()).resolves.toBe(10);

  await vi.waitFor(async () => await expect(sizeRead()).resolves.toBe(15));
});
