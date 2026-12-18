import type { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';

import type {
  RequestEntry,
  RequestStatsResponse,
  RequestsResponse,
} from '../requestTypes.ts';
import { TypedStatement } from '../store/TypedStatement.ts';

import type { RequestQuery } from './requestRows.ts';
import { dayOf, entryOf, pageFilter, plain } from './requestRows.ts';
import type {
  AddressDayRow,
  AddressTotalRow,
  RequestRow,
  RequestStatements,
  StoredRequestRow,
} from './requestStatements.ts';
import {
  REQUEST_COLUMNS,
  prepareRequestStatements,
} from './requestStatements.ts';
import type { StatsPeriod, StatsRow } from './requestStatistics.ts';
import { DAY, HOUR, foldStats } from './requestStatistics.ts';

/**
 * How long the requests and their counts are kept.
 */
export interface RequestRetention {
  /**
   * How long a request is kept, in milliseconds.
   * @default 2592000000 — thirty days
   */
  requestsMs?: number;
  /**
   * The most requests kept, whatever their age. Counted by id, so roughly.
   * @default 1000000
   */
  maxRequests?: number;
  /**
   * How long the counts by hour and by address are kept, in milliseconds.
   * @default 34560000000 — four hundred days
   */
  countsMs?: number;
}

const CHUNK = 5000;

/**
 * The requests the service answered, and their counts by hour and by
 * address, in the monitor store. Triggers keep the counts as the requests
 * are written, so statistics never read the requests themselves.
 */
export class RequestRecords {
  readonly #db: DatabaseSync;
  readonly #statements: RequestStatements;

  /**
   * Read and write the requests through the store's connection.
   * @param database - the store's connection, its tables migrated
   */
  constructor(database: DatabaseSync) {
    this.#db = database;
    this.#statements = prepareRequestStatements(database);
  }

  /**
   * Keep requests, in one transaction.
   * @param rows - the requests, in the order they arrived
   */
  insert(rows: readonly RequestRow[]): void {
    if (rows.length === 0) return;
    const { insert } = this.#statements;
    this.#db.exec('BEGIN');
    try {
      for (const row of rows) {
        insert.run(
          row.at,
          row.durationMs,
          row.method,
          row.route,
          row.path,
          row.status,
          row.address,
          row.rangeId,
          row.access,
          row.source,
          row.detail,
          row.userAgent,
        );
      }
      this.#db.exec('COMMIT');
    } catch (error: unknown) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * A page of requests, the newest first.
   * @param query - which requests
   * @returns them
   */
  page(query: RequestQuery): RequestsResponse {
    const { where, params, limit } = pageFilter(query);
    const rows = new TypedStatement<StoredRequestRow>(
      this.#db.prepare(
        `SELECT ${REQUEST_COLUMNS} FROM requests ${where}
         ORDER BY id DESC LIMIT ?`,
      ),
    ).all(...params, limit + 1);
    const isMore = rows.length > limit;
    if (isMore) rows.pop();
    const requests = new Array<RequestEntry>(rows.length);
    for (let index = 0; index < rows.length; index++) {
      requests[index] = entryOf(rows[index] as StoredRequestRow);
    }
    return {
      requests,
      nextBefore: isMore ? (requests.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * The statistics of every request in a period, from the counts by hour.
   * @param period - the period, from `statsPeriod`
   * @param route - only this route
   * @returns them
   */
  stats(period: StatsPeriod, route?: string): RequestStatsResponse {
    const rows = this.#statements.hours.all(period.from, period.to);
    const statsRows: StatsRow[] = [];
    for (const row of rows) {
      if (route !== undefined && row.route !== route) continue;
      statsRows.push({ ...row, time: row.hour });
    }
    return foldStats(period, statsRows);
  }

  /**
   * The statistics of some addresses in a period, by the day, from the
   * counts by address.
   * @param period - the period, from `statsPeriod`, by the day
   * @param holds - whether an address is one of them
   * @returns them, without routes
   */
  addressStats(
    period: StatsPeriod,
    holds: (address: string) => boolean,
  ): RequestStatsResponse {
    const rows = this.addressDays(period.from, period.to);
    const statsRows: StatsRow[] = [];
    for (const row of rows) {
      if (holds(row.address)) statsRows.push({ ...row, time: row.day });
    }
    return foldStats(period, statsRows);
  }

  /**
   * The counts of every address on every day of a period.
   * @param from - the start, in unix milliseconds
   * @param to - the end, in unix milliseconds
   * @returns them
   */
  addressDays(from: number, to: number): AddressDayRow[] {
    return plain(this.#statements.addressDays.all(dayOf(from), to));
  }

  /**
   * The requests of each address in a period, summed.
   * @param from - the start, in unix milliseconds
   * @param to - the end, in unix milliseconds
   * @param limit - the most addresses, the busiest first; every one when absent
   * @returns them
   */
  addressTotals(from: number, to: number, limit?: number): AddressTotalRow[] {
    const { busiestAddresses, addressTotals } = this.#statements;
    return plain(
      limit === undefined
        ? addressTotals.all(dayOf(from), to)
        : busiestAddresses.all(dayOf(from), to, limit),
    );
  }

  /**
   * Delete the requests past their retention, a few thousand at a time,
   * yielding between, and the counts past theirs.
   * @param now - the current instant, in unix milliseconds
   * @param retention - how long they are kept
   * @returns the requests deleted
   */
  async prune(now: number, retention: RequestRetention = {}): Promise<number> {
    const {
      requestsMs = 30 * DAY,
      maxRequests = 1_000_000,
      countsMs = 400 * DAY,
    } = retention;
    const statements = this.#statements;
    let deleted = 0;
    const maxId = statements.maxId.get()?.id ?? null;
    if (maxId !== null) {
      const firstRecent = statements.firstSince.get(now - requestsMs)?.id;
      const below = Math.max(firstRecent ?? maxId + 1, maxId - maxRequests + 1);
      for (;;) {
        const changes = Number(
          statements.deleteBelow.run(below, CHUNK).changes,
        );
        deleted += changes;
        if (changes < CHUNK) break;
        // eslint-disable-next-line no-await-in-loop -- one chunk at a time, so other writers get the file between them
        await setImmediate();
      }
    }
    statements.deleteHoursBefore.run(
      Math.floor((now - countsMs) / HOUR) * HOUR,
    );
    statements.deleteDaysBefore.run(dayOf(now - countsMs));
    return deleted;
  }
}
