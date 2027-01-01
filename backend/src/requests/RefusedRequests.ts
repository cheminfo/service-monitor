import type { DatabaseSync } from 'node:sqlite';

import type {
  RefusalGroup,
  RefusalsResponse,
  RefusedAddress,
} from '../refusalTypes.ts';
import type { RefusalReason, RowsQuery } from '../requestTypes.ts';
import { TypedStatement } from '../store/TypedStatement.ts';

import type { RuleNames } from './addressColumns.ts';
import { refusedColumns } from './addressColumns.ts';
import { pickRows } from './pickRows.ts';
import { dayOf } from './requestRows.ts';
import type { StatsPeriod } from './requestStatistics.ts';
import { DAY, HOUR, slotsOf } from './requestStatistics.ts';

/**
 * Which refusals are read.
 */
export interface RefusalQuery extends RowsQuery {
  /**
   * Only this address.
   * @default undefined — every one
   */
  address?: string;
  /**
   * The names of the rules, to search and to order by.
   * @default undefined — a rule goes by its id
   */
  ruleNames?: RuleNames;
}

/**
 * The requests refused, by reason and by address, from the counts kept by
 * hour in the monitor store.
 */
export class RefusedRequests {
  readonly #statements: ReturnType<typeof prepareRefusalStatements>;

  /**
   * Read the refusals through the store's connection.
   * @param database - the store's connection, its tables migrated
   */
  constructor(database: DatabaseSync) {
    this.#statements = prepareRefusalStatements(database);
  }

  /**
   * The refusals of a period.
   * @param period - the period, from `statsPeriod`
   * @param ruleOf - the rule naming an address, or null
   * @param query - which refusals
   * @returns them, by reason with a series, and by address
   */
  read(
    period: StatsPeriod,
    ruleOf: (address: string) => number | null,
    query: RefusalQuery = {},
  ): RefusalsResponse {
    const { address = null, ruleNames = new Map(), sort = 'refused' } = query;
    const where = [period.from, period.to, address, address] as const;
    const slots = slotsOf(period);
    const byRefusal = groupsOf(
      this.#statements.series.all(...where),
      period,
      slots.length,
    );
    const found = this.#addresses(period, ruleOf, address);
    const { rows, total, offset } = pickRows(
      found,
      { ...query, sort },
      refusedColumns(ruleNames),
    );
    let requests = 0;
    for (const group of byRefusal) requests += group.requests;
    return {
      ...period,
      slots,
      totals: { requests, addresses: found.length },
      byRefusal,
      addresses: rows,
      total,
      offset,
    };
  }

  /**
   * Delete the counts before a day.
   * @param day - the day's start, in unix milliseconds
   */
  prune(day: number): void {
    this.#statements.deleteBefore.run(day);
  }

  /**
   * The addresses refused in a period.
   * @param period - the period
   * @param ruleOf - the rule naming an address, or null
   * @param address - only this one, or null for every one
   * @returns them, the most refused first
   */
  #addresses(
    period: StatsPeriod,
    ruleOf: (address: string) => number | null,
    address: string | null,
  ): RefusedAddress[] {
    const { from, to } = period;
    const statements = this.#statements;
    const found = new Map<string, RefusedAddress>();
    for (const row of statements.addresses.all(from, to, address, address)) {
      found.set(row.address, {
        ...row,
        ruleId: ruleOf(row.address),
        byRefusal: {},
        served: 0,
      });
    }
    const names = JSON.stringify([...found.keys()]);
    for (const row of statements.reasons.all(from, to, names)) {
      const refused = found.get(row.address);
      if (refused !== undefined) refused.byRefusal[row.refusal] = row.requests;
    }
    for (const row of statements.served.all(dayOf(from), to, names)) {
      const refused = found.get(row.address);
      if (refused !== undefined) refused.served = row.requests;
    }
    return [...found.values()];
  }
}

interface SeriesRow {
  hour: number;
  refusal: RefusalReason;
  requests: number;
}

interface ReasonRow {
  address: string;
  refusal: RefusalReason;
  requests: number;
}

type AddressRow = Pick<
  RefusedAddress,
  'address' | 'refused' | 'busiestHour' | 'firstAt' | 'lastAt'
>;

/**
 * The refusals by reason, each cut into the slots of the period.
 * @param rows - the refusals of each hour and reason
 * @param period - the period
 * @param slotCount - its slots
 * @returns the groups, the most requests first
 */
function groupsOf(
  rows: readonly SeriesRow[],
  period: StatsPeriod,
  slotCount: number,
): RefusalGroup[] {
  const size = period.bucket === 'hour' ? HOUR : DAY;
  const groups = new Map<RefusalReason, RefusalGroup>();
  for (const { hour, refusal, requests } of rows) {
    let group = groups.get(refusal);
    if (group === undefined) {
      const counts = new Array<number>(slotCount).fill(0);
      group = { key: refusal, requests: 0, counts };
      groups.set(refusal, group);
    }
    const slot = Math.floor((hour - period.from) / size);
    group.requests += requests;
    group.counts[slot] = (group.counts[slot] ?? 0) + requests;
  }
  return [...groups.values()].toSorted(
    (a, b) => b.requests - a.requests || a.key.localeCompare(b.key),
  );
}

function prepareRefusalStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  const where = 'hour >= ? AND hour < ? AND (? IS NULL OR address = ?)';
  return {
    series: prepare<SeriesRow>(
      `SELECT hour, refusal, sum(requests) AS requests
       FROM request_refusals WHERE ${where} GROUP BY hour, refusal`,
    ),
    addresses: prepare<AddressRow>(
      `SELECT address, sum(inHour) AS refused, max(inHour) AS busiestHour,
         min(firstAt) AS firstAt, max(lastAt) AS lastAt
       FROM (
         SELECT address, sum(requests) AS inHour, min(firstAt) AS firstAt,
           max(lastAt) AS lastAt
         FROM request_refusals WHERE ${where} GROUP BY hour, address
       )
       GROUP BY address ORDER BY refused DESC, address`,
    ),
    reasons: prepare<ReasonRow>(
      `SELECT address, refusal, sum(requests) AS requests
       FROM request_refusals
       WHERE hour >= ? AND hour < ?
         AND address IN (SELECT value FROM json_each(?))
       GROUP BY address, refusal`,
    ),
    served: prepare<{ address: string; requests: number }>(
      `SELECT address, sum(requests) AS requests
       FROM request_address_days
       WHERE day >= ? AND day < ? AND access = 'allowed'
         AND address IN (SELECT value FROM json_each(?))
       GROUP BY address`,
    ),
    deleteBefore: prepare<never>('DELETE FROM request_refusals WHERE hour < ?'),
  };
}
