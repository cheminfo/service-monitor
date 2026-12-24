import type { DatabaseSync } from 'node:sqlite';

import type { AccessStatusCounts } from '../accessStatusTypes.ts';
import type {
  RequestEntry,
  RequestStatsResponse,
  RequestsResponse,
} from '../requestTypes.ts';
import { RestoreRecords } from '../restore/RestoreRecords.ts';
import { TypedStatement } from '../store/TypedStatement.ts';
import { UsageRecords } from '../usage/UsageRecords.ts';

import { RefusedRequests } from './RefusedRequests.ts';
import type { RequestRetention } from './requestRetention.ts';
import { pruneRequests } from './requestRetention.ts';
import type { RequestQuery } from './requestRows.ts';
import { dayOf, entryOf, pageFilter, plain } from './requestRows.ts';
import type {
  AddressDayRow,
  AddressTotalRow,
  RequestRow,
  RequestStatements,
  RuleTotalRow,
  StoredRequestRow,
} from './requestStatements.ts';
import {
  REQUEST_COLUMNS,
  prepareRequestStatements,
  valuesOf,
} from './requestStatements.ts';
import type { StatsPeriod, StatsRow } from './requestStatistics.ts';
import { DAY, foldStats } from './requestStatistics.ts';

/**
 * The requests the service answered, and their counts by hour, by address, by
 * rule and by refusal, in the monitor store. Triggers keep the counts as the
 * requests are written, so statistics never read the requests themselves.
 */
export class RequestRecords {
  /** The requests refused, by reason and by address. */
  readonly refused: RefusedRequests;

  /** What was answered each day and each month, kept for good. */
  readonly usage: UsageRecords;

  /** The requests read again from the access log, for a new file. */
  readonly restore: RestoreRecords;

  readonly #db: DatabaseSync;
  readonly #statements: RequestStatements;

  /**
   * Read and write the requests through the store's connection.
   * @param database - the store's connection, its tables migrated
   */
  constructor(database: DatabaseSync) {
    this.#db = database;
    this.#statements = prepareRequestStatements(database);
    this.refused = new RefusedRequests(database);
    this.usage = new UsageRecords(database);
    this.restore = new RestoreRecords(database, this.usage);
  }

  /**
   * Keep requests and count them, in one transaction.
   * @param rows - the requests, in the order they arrived
   */
  insert(rows: readonly RequestRow[]): void {
    if (rows.length === 0) return;
    const { insert } = this.#statements;
    this.#db.exec('BEGIN');
    try {
      for (const row of rows) {
        insert.run(...valuesOf(row));
      }
      this.usage.add(rows);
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
   * @param part - only this part of it, `''` for the requests without one
   * @returns them
   */
  stats(
    period: StatsPeriod,
    route?: string,
    part?: string,
  ): RequestStatsResponse {
    const rows = this.#statements.hours.all(period.from, period.to);
    const statsRows: StatsRow[] = [];
    for (const row of rows) {
      if (route !== undefined && row.route !== route) continue;
      if (part !== undefined && row.part !== part) continue;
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
   * The statistics of the requests a rule decided in a period, by the day.
   * @param period - the period, from `statsPeriod`, by the day
   * @param ruleId - the rule
   * @returns them, without routes
   */
  ruleStats(period: StatsPeriod, ruleId: number): RequestStatsResponse {
    const { ruleDays } = this.#statements;
    const statsRows: StatsRow[] = [];
    for (const row of ruleDays.all(period.from, period.to, ruleId)) {
      statsRows.push({ ...row, time: row.day });
    }
    return foldStats(period, statsRows);
  }

  /**
   * What one address sent over the last days, served and refused, the
   * current day included.
   * @param address - the address, as it is kept
   * @param now - the current instant, in unix milliseconds
   * @param spans - the numbers of days
   * @returns the counts of each span, in their order
   */
  addressRecent(
    address: string,
    now: number,
    spans: readonly number[],
  ): AccessStatusCounts[] {
    const today = dayOf(now);
    const counts: AccessStatusCounts[] = [];
    for (const days of spans) counts.push({ days, served: 0, refused: 0 });
    const longest = Math.max(0, ...spans);
    const rows = this.#statements.addressAccess.all(
      address,
      today - (longest - 1) * DAY,
    );
    for (const { day, access, requests } of rows) {
      for (const count of counts) {
        if (day <= today - count.days * DAY) continue;
        if (access === 'allowed') count.served += requests;
        else count.refused += requests;
      }
    }
    return counts;
  }

  /**
   * The requests each rule decided from each address in a period, summed.
   * @param from - the start, in unix milliseconds
   * @param to - the end, in unix milliseconds
   * @returns them
   */
  ruleTotals(from: number, to: number): RuleTotalRow[] {
    return plain(this.#statements.ruleTotals.all(dayOf(from), to));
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
   * yielding between, and the counts past theirs, when they have one. The
   * usage is kept, and its months that have ended are closed.
   * @param now - the current instant, in unix milliseconds
   * @param retention - how long they are kept
   * @returns the requests deleted
   */
  async prune(now: number, retention: RequestRetention = {}): Promise<number> {
    const deleted = await pruneRequests(this.#statements, now, retention);
    const { countsMs } = retention;
    if (countsMs !== undefined) this.refused.prune(dayOf(now - countsMs));
    await this.usage.close(now);
    return deleted;
  }
}
