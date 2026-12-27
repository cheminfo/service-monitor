import type { StatisticsGroup, StatisticsPeriod } from '../types.ts';
import type { UsageSeries, UsageSlots } from '../usage/usageWords.ts';
import { daySlots, hourSlots, monthSlots } from '../usage/usageWords.ts';

const SERIES_NAMES = { visits: 'Visits', requests: 'Requests' } as const;

/**
 * What a line of a chart is called.
 * @param key - `visits` or `requests`
 * @returns its name
 */
export function seriesName(key: string): string {
  return key === 'visits' ? SERIES_NAMES.visits : SERIES_NAMES.requests;
}

/**
 * The visits of the last twelve months.
 * @param months - the months with a request, the newest first
 * @returns the series, the oldest month first
 */
export function visitsByMonth(
  months: readonly StatisticsPeriod[],
): UsageSeries {
  return visitsIn(monthSlots(months[0]?.start ?? 0), months);
}

/**
 * The visits of each day of a month, up to its last day or to today.
 * @param month - the month's start, in unix milliseconds, UTC
 * @param days - the days with a request
 * @returns the series
 */
export function visitsByDay(
  month: number,
  days: readonly StatisticsPeriod[],
): UsageSeries {
  return visitsIn(daySlots(month), days);
}

/**
 * The requests of each hour of the day, over a month.
 * @param hours - the hours with a request, `00` to `23`
 * @returns the series
 */
export function requestsByHour(hours: readonly StatisticsGroup[]): UsageSeries {
  const counts = new Map<number, number>();
  for (const { key, requests } of hours) counts.set(Number(key), requests);
  return seriesOf(hourSlots(), counts, 'requests');
}

/**
 * The routes the host names, under their names.
 * @param routes - the routes, by key
 * @param names - what each is called
 * @returns them, in their order
 */
export function namedRoutes(
  routes: readonly StatisticsGroup[],
  names: Readonly<Record<string, string>>,
): StatisticsGroup[] {
  const named: StatisticsGroup[] = [];
  for (const { key, requests } of routes) {
    const name = names[key];
    if (name !== undefined) named.push({ key: name, requests });
  }
  return named;
}

function visitsIn(
  slots: UsageSlots,
  periods: readonly StatisticsPeriod[],
): UsageSeries {
  const counts = new Map<number, number>();
  for (const { start, visits } of periods) counts.set(start, visits);
  return seriesOf(slots, counts, 'visits');
}

function seriesOf(
  { slots, names }: UsageSlots,
  counted: ReadonlyMap<number, number>,
  key: keyof typeof SERIES_NAMES,
): UsageSeries {
  const counts: number[] = [];
  let total = 0;
  for (const slot of slots) {
    const count = counted.get(slot) ?? 0;
    counts.push(count);
    total += count;
  }
  return { slots, names, groups: [{ key, requests: total, counts }] };
}
