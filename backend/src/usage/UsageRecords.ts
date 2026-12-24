import type { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';

import type { RequestRow } from '../requests/requestStatements.ts';
import type {
  UsageGroup,
  UsageMonthResponse,
  UsagePeriod,
} from '../usageTypes.ts';
import { OTHER_KEY } from '../usageTypes.ts';

import type { UsageDimension } from './foldUsage.ts';
import { VISIT_GAP, foldUsage, monthOf } from './foldUsage.ts';
import type { UsageStatements } from './usageStatements.ts';
import { prepareUsageStatements } from './usageStatements.ts';

/**
 * The values kept of each dimension of a month that has ended.
 */
export const KEPT_KEYS = 100;

/**
 * How long after its end a month is closed, so a request still waiting to be
 * written is counted first.
 */
const CLOSING_DELAY = 86_400_000;

const CHUNK = 5000;

/**
 * What the service answered each day and each month, kept for good. The
 * counts are written with the requests and never read them again, so they
 * outlive them.
 */
export class UsageRecords {
  readonly #db: DatabaseSync;
  readonly #statements: UsageStatements;

  /**
   * Read and write the usage through the store's connection.
   * @param database - the store's connection, its tables migrated
   */
  constructor(database: DatabaseSync) {
    this.#db = database;
    this.#statements = prepareUsageStatements(database);
  }

  /**
   * Count requests. Call it in the transaction that keeps them, after its
   * first write.
   * @param requests - the requests, in the order they arrived
   * @param origin - `restored` for those read from the access log, which are
   * older than those recorded meanwhile
   */
  add(
    requests: readonly RequestRow[],
    origin: 'recorded' | 'restored' = 'recorded',
  ): void {
    const { add } = this.#statements;
    const { find, see } = this.#statements[origin];
    const visitors = new Map<string, number>();
    for (const { address } of requests) {
      if (visitors.has(address)) continue;
      const lastAt = find.get(address)?.lastAt;
      if (lastAt !== undefined) visitors.set(address, lastAt);
    }
    for (const row of foldUsage(requests, visitors)) {
      add.run(
        row.period,
        row.start,
        row.dimension,
        row.key,
        row.requests,
        row.refused,
        row.clientErrors,
        row.serverErrors,
        row.timed,
        row.durationMs,
        row.bytes,
        row.addresses,
        row.visits,
        row.lastAt,
      );
    }
    for (const [address, lastAt] of visitors) see.run(address, lastAt);
  }

  /**
   * Every month with a request.
   * @returns them, the newest first
   */
  months(): UsagePeriod[] {
    return copies(this.#statements.months.all());
  }

  /**
   * One month in detail.
   * @param time - an instant of the month, in unix milliseconds
   * @returns the month, or null when no request came in it
   */
  month(time: number): UsageMonthResponse | null {
    const start = monthOf(time);
    const { month, days, groups, hours } = this.#statements;
    const total = month.get(start);
    if (total === undefined) return null;
    const date = new Date(start);
    const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1);
    const busiest = (dimension: UsageDimension): UsageGroup[] =>
      copies(groups.all(start, dimension, OTHER_KEY, KEPT_KEYS + 1));
    return {
      month: { ...total },
      days: copies(days.all(start, end)),
      hours: copies(hours.all(start)),
      routes: busiest('route'),
      statuses: busiest('status'),
      sources: busiest('source'),
      addresses: busiest('address'),
      agents: busiest('agent'),
      referrers: busiest('referrer'),
    };
  }

  /**
   * Close the months that have ended: only the busiest values of each
   * dimension stay, and the others are summed in one. The addresses not seen
   * this month are forgotten. A few thousand rows at a time, yielding between.
   * @param now - the current instant, in unix milliseconds
   */
  async close(now: number): Promise<void> {
    const { crowded, quietest, forget, isRestoring } = this.#statements;
    // A month still being read from the access log has not all its requests.
    if (isRestoring.get() !== undefined) return;
    const open = monthOf(now - CLOSING_DELAY);
    for (const { start, dimension } of crowded.all(open, KEPT_KEYS + 1)) {
      const rows = quietest.all(start, dimension, OTHER_KEY, KEPT_KEYS);
      for (let from = 0; from < rows.length; from += CHUNK) {
        this.#merge(start, dimension, rows.slice(from, from + CHUNK));
        // eslint-disable-next-line no-await-in-loop -- one chunk at a time, so other writers get the file between them
        await setImmediate();
      }
    }
    const before = Math.min(open, now - VISIT_GAP);
    while (Number(forget.run(before, CHUNK).changes) === CHUNK) {
      // eslint-disable-next-line no-await-in-loop -- one chunk at a time, so other writers get the file between them
      await setImmediate();
    }
  }

  #merge(
    start: number,
    dimension: UsageDimension,
    rows: ReadonlyArray<{ key: string }>,
  ): void {
    const { merge, remove } = this.#statements;
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      for (const { key } of rows) {
        // Another process may have merged it meanwhile: then nothing is added.
        merge.run(OTHER_KEY, start, dimension, key);
        remove.run(start, dimension, key);
      }
      this.#db.exec('COMMIT');
    } catch (error: unknown) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }
}

/**
 * Rows as plain objects, which `node:sqlite` does not answer.
 * @param rows - the rows
 * @returns them, copied
 */
function copies<T extends object>(rows: readonly T[]): T[] {
  const copied: T[] = [];
  for (const row of rows) copied.push({ ...row });
  return copied;
}
