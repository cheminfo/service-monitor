/* eslint-disable no-await-in-loop -- the files and their lines are read in order */
import { setTimeout as delay } from 'node:timers/promises';

import type { FastifyBaseLogger, FastifyInstance } from 'fastify';

import type { RequestRetention } from '../requests/requestRetention.ts';
import { REQUESTS_MS } from '../requests/requestRetention.ts';
import type { RequestRow } from '../requests/requestStatements.ts';
import { DAY } from '../requests/requestStatistics.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import type { AccessLogFile } from './accessLogFiles.ts';
import { isMissing, listAccessLogs, readLines } from './accessLogFiles.ts';
import { parseAccessLine } from './parseAccessLine.ts';
import type { RouteOf } from './requestOfLine.ts';
import { collectRoutes, rowOf } from './requestOfLine.ts';

/**
 * The lines written together, few enough for a request to be answered
 * meanwhile.
 */
const BATCH = 500;

/**
 * How long the server is left alone between two batches, in milliseconds.
 */
const PAUSE_MS = 5;

/**
 * Where the log is, and the store it fills.
 */
export interface RestoreOptions {
  store: () => Promise<MonitorStore>;
  /**
   * The folder of the logs given to `apacheLogs`.
   */
  logsDirectory: string;
  /**
   * @default ninety days; the counts for good
   */
  retention?: RequestRetention;
}

/**
 * Fill a new store from the access log once the server is ready, while it
 * answers. Only the lines of the routes of the scope are read. A reading cut
 * short by a stop goes on at the next start, and closing the server waits for
 * the batch being written.
 *
 * The log does not say the time an answer took, its source, its detail, the
 * part of its route or the rule that decided: they stay unknown.
 * @param fastify - the scope, before its routes are registered
 * @param options - the log and the store
 */
export function restoreOnReady(
  fastify: FastifyInstance,
  options: RestoreOptions,
): void {
  const routeOf = collectRoutes(fastify);
  const stopping = new AbortController();
  let running: Promise<void> | undefined;

  fastify.addHook('onReady', async () => {
    running = (async () => {
      try {
        await restoreRequests(options, routeOf, stopping.signal, fastify.log);
      } catch (error: unknown) {
        fastify.log.error(
          { err: error },
          'the access log was not read to its end; the next start goes on',
        );
      }
    })();
  });
  fastify.addHook('onClose', async () => {
    stopping.abort();
    await running;
  });
}

/**
 * Read the access log into the store, from where the last reading stopped.
 * @param options - the log and the store
 * @param routeOf - finds the route of an address
 * @param signal - stops the reading between two batches
 * @param logger - told what was read
 */
async function restoreRequests(
  options: RestoreOptions,
  routeOf: RouteOf,
  signal: AbortSignal,
  logger: FastifyBaseLogger,
): Promise<void> {
  const { store, logsDirectory, retention = {} } = options;
  const { requestsMs = REQUESTS_MS, countsMs = Infinity } = retention;
  const { requests: records } = await store();
  const { restore } = records;
  const begun = restore.begin(performance.timeOrigin);
  if (begun === null) return;
  const now = Date.now();
  const limits = {
    requestsSince: now - requestsMs,
    countsSince: now - countsMs,
  };
  let progress = begun;
  if (progress.nextId === null) {
    const room = await countLines(logsDirectory, limits.requestsSince);
    progress = { ...progress, nextId: restore.firstId(room) };
  }
  let requests = 0;
  let unread = 0;

  const readFile = async (file: AccessLogFile): Promise<void> => {
    const { until } = progress;
    let seen = file.day === progress.day ? progress.lines : 0;
    let skipped = seen;
    let rows: RequestRow[] = [];
    let waiting = 0;
    const write = async () => {
      const to = { day: file.day, lines: seen };
      progress = restore.write(rows, progress, to, limits);
      requests += rows.length;
      rows = [];
      waiting = 0;
      await delay(PAUSE_MS);
    };
    for await (const line of readLines(file, (error) => {
      logger.warn({ err: error, file: file.path }, 'damaged access log');
    })) {
      if (skipped > 0) {
        skipped--;
        continue;
      }
      seen++;
      waiting++;
      const said = parseAccessLine(line);
      if (said === null) unread++;
      const route = said && routeOf(said.method, said.url);
      // A line gives the second: the last one before the instant is left out,
      // rather than counted twice.
      if (said && route && said.at + 1000 <= until) {
        rows.push(rowOf(said, route));
      }
      if (rows.length < BATCH && waiting < 20 * BATCH) continue;
      await write();
      if (signal.aborted) return;
    }
    await write();
  };

  // A day compressed while it is read is found again under its new name.
  for (let attempt = 0; ; attempt++) {
    try {
      for (const file of await listAccessLogs(logsDirectory)) {
        if (file.day < progress.day) continue;
        await readFile(file);
        if (signal.aborted) return;
      }
      break;
    } catch (error: unknown) {
      if (!isMissing(error) || attempt === 3) throw error;
    }
  }
  restore.finish(progress.until, Date.now());
  if (requests + unread > 0) {
    logger.info(
      `${requests} requests read from the access log, ${unread} lines not understood`,
    );
  }
}

/**
 * Count the lines of the days whose requests are kept.
 * @param logsDirectory - the folder of the logs
 * @param since - the oldest request kept, in unix milliseconds
 * @returns how many, those that name no request included
 */
async function countLines(
  logsDirectory: string,
  since: number,
): Promise<number> {
  const first = new Date(since - DAY).toISOString().slice(0, 10);
  let count = 0;
  for (const file of await listAccessLogs(logsDirectory)) {
    if (file.day < first) continue;
    for await (const line of readLines(file)) if (line !== '') count++;
  }
  return count;
}
