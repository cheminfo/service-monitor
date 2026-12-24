import { routeKey } from '../access/guardedParts.ts';
import type {
  RequestBucket,
  RequestCounts,
  RequestGroup,
  RequestStatsResponse,
  RouteGroup,
} from '../requestTypes.ts';

import type { CountsRow } from './requestStatements.ts';

export const HOUR = 3_600_000;
export const DAY = 86_400_000;

/**
 * The longest period read at once.
 */
export const MAX_SPAN = 400 * DAY;

/**
 * The longest period read by the hour: past it, a period is read by the day.
 */
export const MAX_HOURLY_SPAN = 31 * DAY;

/**
 * A period, cut into slots of a bucket.
 */
export interface StatsPeriod {
  /**
   * The first slot's start, in unix milliseconds.
   */
  from: number;
  /**
   * The end of the last slot, in unix milliseconds.
   */
  to: number;
  bucket: RequestBucket;
}

/**
 * Settle the period a reader asks for.
 *
 * - The last day when nothing is asked.
 * - At most `MAX_SPAN`, ending where it was asked to.
 * - By the hour up to a week, by the day past it, and never by the hour past
 *   `MAX_HOURLY_SPAN`.
 * - Widened to whole slots, in UTC.
 * @param query - what the reader asked
 * @param query.from - the start, in unix milliseconds
 * @param query.to - the end, in unix milliseconds
 * @param query.bucket - how finely it is cut
 * @param now - the current instant, in unix milliseconds
 * @returns the period
 */
export function statsPeriod(
  query: { from?: number; to?: number; bucket?: RequestBucket },
  now: number,
): StatsPeriod {
  const to = query.to ?? now;
  const from = Math.max(query.from ?? to - DAY, to - MAX_SPAN);
  let bucket = query.bucket ?? (to - from <= 7 * DAY ? 'hour' : 'day');
  if (bucket === 'hour' && to - from > MAX_HOURLY_SPAN) bucket = 'day';
  const size = bucket === 'hour' ? HOUR : DAY;
  const alignedFrom = Math.floor(from / size) * size;
  const alignedTo = Math.max(
    alignedFrom + size,
    Math.ceil(Math.max(to, from + 1) / size) * size,
  );
  return { from: alignedFrom, to: alignedTo, bucket };
}

/**
 * A row of counts and where it falls.
 */
export interface StatsRow extends CountsRow {
  /**
   * The start of its hour or day, in unix milliseconds.
   */
  time: number;
  source: string;
  access: string;
  /**
   * Its route, for the rows that keep one.
   */
  route?: string;
  /**
   * The part of the route, `''` for none.
   */
  part?: string;
}

/**
 * Fold rows of counts into the statistics of a period.
 *
 * - `bySource` counts the requests answered, `byAccess` every request.
 * - `byRoute` is filled from the rows that keep a route.
 * - Each group is ordered from the most requests.
 * @param period - the period, from `statsPeriod`
 * @param rows - the rows, each inside the period
 * @returns the statistics
 */
export function foldStats(
  period: StatsPeriod,
  rows: Iterable<StatsRow>,
): RequestStatsResponse {
  const size = period.bucket === 'hour' ? HOUR : DAY;
  const slots = slotsOf(period);
  const slotCount = slots.length;
  const totals = emptyCounts();
  const bySource = new Map<string, RequestGroup>();
  const byAccess = new Map<string, RequestGroup>();
  const byRoute = new Map<string, RouteGroup>();
  for (const row of rows) {
    const slot = Math.floor((row.time - period.from) / size);
    if (slot < 0 || slot >= slotCount) continue;
    addCounts(totals, row);
    if (row.access === 'allowed') {
      addToGroup(bySource, row.source, {}, row, slot, slotCount);
    }
    addToGroup(byAccess, row.access, {}, row, slot, slotCount);
    if (row.route === undefined) continue;
    const place = { route: row.route, part: row.part || null };
    const key = routeKey(place.route, place.part);
    const answered: Record<string, number> = {};
    const named = { ...place, answered };
    const group = addToGroup(byRoute, key, named, row, slot, slotCount);
    if (row.access === 'allowed') {
      const before = group.answered[row.source] ?? 0;
      group.answered[row.source] = before + row.requests;
    }
  }
  return {
    from: period.from,
    to: period.to,
    bucket: period.bucket,
    slots,
    totals,
    bySource: ordered(bySource),
    byAccess: ordered(byAccess),
    byRoute: ordered(byRoute),
  };
}

/**
 * The start of each slot of a period.
 * @param period - the period, from `statsPeriod`
 * @returns them, in unix milliseconds
 */
export function slotsOf(period: StatsPeriod): number[] {
  const size = period.bucket === 'hour' ? HOUR : DAY;
  const slotCount = Math.round((period.to - period.from) / size);
  const slots = new Array<number>(slotCount);
  for (let index = 0; index < slotCount; index++) {
    slots[index] = period.from + index * size;
  }
  return slots;
}

/**
 * Counts of nothing.
 * @returns them
 */
export function emptyCounts(): RequestCounts {
  return { requests: 0, clientErrors: 0, serverErrors: 0, durationMs: 0 };
}

/**
 * Add a row's counts to a sum.
 * @param sum - the sum, changed
 * @param row - the row
 */
export function addCounts(sum: RequestCounts, row: CountsRow): void {
  sum.requests += row.requests;
  sum.clientErrors += row.clientErrors;
  sum.serverErrors += row.serverErrors;
  sum.durationMs += row.durationMs;
}

/**
 * Add a row to its group, creating the group on its first row.
 * @param groups - the groups by key, changed
 * @param key - the row's key in this dimension
 * @param named - what else names the group
 * @param row - the row
 * @param slot - the row's slot
 * @param slotCount - the slots of a series
 * @returns the group
 */
function addToGroup<T extends object>(
  groups: Map<string, RequestGroup & T>,
  key: string,
  named: T,
  row: CountsRow,
  slot: number,
  slotCount: number,
): RequestGroup & T {
  let group = groups.get(key);
  if (group === undefined) {
    group = {
      key,
      ...named,
      ...emptyCounts(),
      counts: new Array<number>(slotCount).fill(0),
    };
    groups.set(key, group);
  }
  addCounts(group, row);
  group.counts[slot] = (group.counts[slot] ?? 0) + row.requests;
  return group;
}

/**
 * The groups, the most requests first, then by key.
 * @param groups - the groups by key
 * @returns them, ordered
 */
function ordered<T extends RequestGroup>(groups: Map<string, T>): T[] {
  return [...groups.values()].toSorted(
    (a, b) => b.requests - a.requests || a.key.localeCompare(b.key),
  );
}
