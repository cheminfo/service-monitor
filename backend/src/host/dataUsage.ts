import type { Dirent } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

import type { DataUsage, LogsUsage } from '../types.ts';

/**
 * How long a measurement is kept, in milliseconds.
 */
const KEPT_MS = 60_000;

/**
 * A walk may take this share of the time at most: one that took a minute is
 * kept twenty.
 */
const REST_PER_WALK = 20;

/**
 * How long the first reading waits for its walk, in milliseconds.
 */
const FIRST_WAIT_MS = 500;

const DATABASE_FILE =
  /^(?<database>.+\.(?:sqlite3?|db))(?:-(?:wal|shm|journal))?$/;
const DAY_IN_NAME = /\d{4}-\d{2}-\d{2}/;

interface Measurement {
  usage?: DataUsage;
  walk?: Promise<void>;
  /**
   * When the next walk may start, in unix milliseconds.
   */
  nextAt: number;
}

const measurements = new Map<string, Measurement>();

/**
 * Reads what a data directory holds: its size, its SQLite databases and its `logs` folder.
 *
 * - The last measurement is answered at once, and a new one starts behind it when it is a minute old.
 * - The first reading waits half a second at most, then answers `undefined`.
 * - A directory that takes long to walk is walked less often.
 * @param directory - the data directory
 * @returns the last measurement, or `undefined` before the first one ends
 */
export async function readDataUsage(
  directory: string,
): Promise<DataUsage | undefined> {
  const path = resolve(directory);
  let measurement = measurements.get(path);
  if (measurement === undefined) {
    measurement = { nextAt: 0 };
    measurements.set(path, measurement);
  }
  if (measurement.walk === undefined && Date.now() >= measurement.nextAt) {
    measurement.walk = measure(path, measurement);
  }
  if (measurement.usage === undefined && measurement.walk !== undefined) {
    await waitAtMost(measurement.walk, FIRST_WAIT_MS);
  }
  return measurement.usage;
}

async function measure(path: string, measurement: Measurement): Promise<void> {
  const start = performance.now();
  measurement.usage = await measureDataUsage(path);
  const tookMs = performance.now() - start;
  measurement.nextAt = Date.now() + Math.max(KEPT_MS, tookMs * REST_PER_WALK);
  measurement.walk = undefined;
}

/**
 * Walks a data directory, one file at a time.
 *
 * - Symbolic links are not followed.
 * - What cannot be read, or is deleted meanwhile, is left out.
 * @param directory - the data directory
 * @returns what it holds
 */
export async function measureDataUsage(directory: string): Promise<DataUsage> {
  const databases = new Map<string, number>();
  const logs = new Map<string, LogsUsage>();
  let size = 0;
  let files = 0;

  const folders = [directory];
  for (;;) {
    const folder = folders.pop();
    if (folder === undefined) break;
    // eslint-disable-next-line no-await-in-loop -- one at a time, to leave the disk to the service
    for (const entry of await entriesOf(folder)) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) folders.push(path);
      if (!entry.isFile()) continue;
      // eslint-disable-next-line no-await-in-loop -- one at a time, to leave the disk to the service
      const stats = await lstat(path).catch(() => undefined);
      if (stats === undefined) continue;
      size += stats.size;
      files++;

      const name = relative(directory, path).replaceAll(sep, '/');
      const database = DATABASE_FILE.exec(name)?.groups?.database;
      if (database !== undefined) {
        databases.set(database, (databases.get(database) ?? 0) + stats.size);
      }
      if (name.startsWith('logs/')) {
        const parts = name.split('/');
        const folderName = parts.length > 2 ? (parts[1] ?? '') : '';
        const day =
          DAY_IN_NAME.exec(entry.name)?.[0] ??
          stats.mtime.toISOString().slice(0, 10);
        const usage = logs.get(folderName) ?? {
          folder: folderName,
          size: 0,
          files: 0,
          firstDay: day,
          lastAt: 0,
        };
        logs.set(folderName, usage);
        usage.size += stats.size;
        usage.files++;
        if (day < usage.firstDay) usage.firstDay = day;
        usage.lastAt = Math.max(usage.lastAt, Math.round(stats.mtimeMs));
      }
    }
  }

  return {
    measuredAt: Date.now(),
    size,
    files,
    databases: Array.from(databases, ([path, bytes]) => ({
      path,
      size: bytes,
    })).toSorted((a, b) => b.size - a.size || a.path.localeCompare(b.path)),
    logs: Array.from(logs.values()).toSorted((a, b) =>
      a.folder.localeCompare(b.folder),
    ),
  };
}

async function entriesOf(folder: string): Promise<Dirent[]> {
  try {
    return await readdir(folder, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function waitAtMost(promise: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<void>((done) => {
    timer = setTimeout(done, ms);
  });
  await Promise.race([promise, timeout]);
  clearTimeout(timer);
}
