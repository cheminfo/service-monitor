import { addCounts, emptyCounts } from '../requests/requestStatistics.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type { AccessRangeCounts, AccessRangesResponse } from '../types.ts';

/**
 * Every range with the requests its addresses sent in a period, each address
 * counted for the range it falls in most specifically.
 * @param store - the store
 * @param from - the start, in unix milliseconds
 * @param to - the end, in unix milliseconds
 * @param now - the current instant, in unix milliseconds
 * @returns the ranges, by their network address
 */
export function countsByRange(
  store: MonitorStore,
  from: number,
  to: number,
  now: number,
): AccessRangesResponse['ranges'] {
  const rangeOf = store.access.attribution(now);
  const counts = new Map<number, AccessRangeCounts>();
  for (const row of store.requests.addressTotals(from, to)) {
    const rangeId = rangeOf(row.address);
    if (rangeId === null) continue;
    let sum = counts.get(rangeId);
    if (sum === undefined) {
      sum = {
        ...emptyCounts(),
        blocked: 0,
        limited: 0,
        addresses: 0,
        lastAt: null,
      };
      counts.set(rangeId, sum);
    }
    addCounts(sum, row);
    sum.blocked += row.blocked;
    sum.limited += row.limited;
    sum.addresses += 1;
    sum.lastAt = Math.max(sum.lastAt ?? 0, row.lastAt);
  }
  const ranges = store.access.list();
  const result: AccessRangesResponse['ranges'] = new Array(ranges.length);
  for (let index = 0; index < ranges.length; index++) {
    const range = ranges[index] as (typeof ranges)[0];
    result[index] = {
      ...range,
      counts: counts.get(range.id) ?? {
        ...emptyCounts(),
        blocked: 0,
        limited: 0,
        addresses: 0,
        lastAt: null,
      },
    };
  }
  return result;
}
