import { routeKey } from '../access/guardedParts.ts';
import type { RequestRow } from '../requests/requestStatements.ts';
import type { UsageCounts } from '../usageTypes.ts';

/**
 * What the requests of a month are counted by.
 */
export type UsageDimension =
  | 'total'
  | 'hour'
  | 'route'
  | 'status'
  | 'source'
  | 'address'
  | 'agent'
  | 'referrer';

/**
 * A row of `usage_counts`.
 */
export interface UsageRow extends UsageCounts {
  period: 'day' | 'month';
  start: number;
  dimension: UsageDimension;
  key: string;
  addresses: number;
  visits: number;
}

const DAY = 86_400_000;

/**
 * How long an address sends nothing before its next request is a new visit.
 */
export const VISIT_GAP = 1_800_000;

/**
 * Count requests by day and by month.
 * @param requests - the requests, in the order they arrived
 * @param visitors - when each address last sent a request, for the addresses
 * known; brought up to date
 * @returns the counts to add to the table
 */
export function foldUsage(
  requests: readonly RequestRow[],
  visitors: Map<string, number>,
): UsageRow[] {
  const rows = new Map<string, UsageRow>();
  for (const request of requests) {
    const { at, address, access, source, referrer } = request;
    const { route, part, status, userAgent } = request;
    const day = Math.floor(at / DAY) * DAY;
    const month = monthOf(at);
    const last = visitors.get(address) ?? Number.NEGATIVE_INFINITY;
    visitors.set(address, Math.max(at, last));
    const isVisit = at - last > VISIT_GAP;

    const dayTotal = add(rows, 'day', day, 'total', '', request);
    const monthTotal = add(rows, 'month', month, 'total', '', request);
    if (last < day) dayTotal.addresses++;
    if (last < month) monthTotal.addresses++;
    if (isVisit) {
      dayTotal.visits++;
      monthTotal.visits++;
    }

    const hour = new Date(at).toISOString().slice(11, 13);
    const place = routeKey(route, part || null);
    add(rows, 'month', month, 'hour', hour, request);
    add(rows, 'month', month, 'route', place, request);
    add(rows, 'month', month, 'status', String(status), request);
    if (access === 'allowed') {
      add(rows, 'month', month, 'source', source, request);
    }
    add(rows, 'month', month, 'address', address, request);
    add(rows, 'month', month, 'agent', userAgent ?? '', request);
    add(rows, 'month', month, 'referrer', referrer, request);
  }
  return [...rows.values()];
}

/**
 * The start of the month an instant falls in, UTC.
 * @param time - the instant, in unix milliseconds
 * @returns the month's start
 */
export function monthOf(time: number): number {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth());
}

function add(
  rows: Map<string, UsageRow>,
  period: UsageRow['period'],
  start: number,
  dimension: UsageDimension,
  key: string,
  request: RequestRow,
): UsageRow {
  const id = `${period} ${start} ${dimension} ${key}`;
  let row = rows.get(id);
  if (row === undefined) {
    row = {
      period,
      start,
      dimension,
      key,
      requests: 0,
      refused: 0,
      clientErrors: 0,
      serverErrors: 0,
      timed: 0,
      durationMs: 0,
      bytes: 0,
      addresses: 0,
      visits: 0,
      lastAt: 0,
    };
    rows.set(id, row);
  }
  row.requests++;
  if (request.access !== 'allowed') row.refused++;
  if (request.status >= 500) row.serverErrors++;
  else if (request.status >= 400) row.clientErrors++;
  if (request.durationMs > 0) row.timed++;
  row.durationMs += request.durationMs;
  row.bytes += request.bytes;
  row.lastAt = Math.max(row.lastAt, request.at);
  return row;
}
