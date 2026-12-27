import type { ChartedGroup } from '../requests/RequestsChart.tsx';
import type { UsageCounts, UsageGroup, UsagePeriod } from '../types.ts';
import { OTHER_KEY } from '../usageTypes.ts';

const DAY = 86_400_000;

const MONTH_NAME = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const SHORT_MONTH_NAME = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const DAY_NAME = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/**
 * What a month is called.
 * @param start - its start, in unix milliseconds, UTC
 * @returns e.g. `December 2026`
 */
export function monthName(start: number): string {
  return MONTH_NAME.format(start);
}

/**
 * What a day is called.
 * @param start - its start, in unix milliseconds, UTC
 * @returns e.g. `Thu 24 Dec`
 */
export function dayName(start: number): string {
  return DAY_NAME.format(start).replace(',', '');
}

/**
 * The month as the routes name it.
 * @param start - its start, in unix milliseconds, UTC
 * @returns e.g. `2026-12`
 */
export function monthId(start: number): string {
  return new Date(start).toISOString().slice(0, 7);
}

/**
 * What a value of a list is called.
 * @param key - the value
 * @param none - what the requests without one are called
 * @returns its name
 */
export function keyName(key: string, none: string): string {
  if (key === OTHER_KEY) return 'All the others';
  return key === '' ? none : key;
}

/**
 * The slots of a chart, and what each is called.
 */
export interface UsageSlots {
  slots: number[];
  names: string[];
}

/**
 * The slots of a chart, and its lines.
 */
export interface UsageSeries extends UsageSlots {
  groups: ChartedGroup[];
}

/**
 * Twelve months, those without a request included.
 * @param last - the start of the last one, in unix milliseconds, UTC
 * @returns the slots, the oldest month first
 */
export function monthSlots(last: number): UsageSlots {
  const newest = new Date(last);
  const slots: number[] = [];
  const names: string[] = [];
  for (let back = 11; back >= 0; back--) {
    const start = Date.UTC(
      newest.getUTCFullYear(),
      newest.getUTCMonth() - back,
    );
    slots.push(start);
    names.push(SHORT_MONTH_NAME.format(start));
  }
  return { slots, names };
}

/**
 * The days of a month, up to its last one or to today.
 * @param month - the month's start, in unix milliseconds, UTC
 * @returns the slots
 */
export function daySlots(month: number): UsageSlots {
  const date = new Date(month);
  const end = Math.min(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1),
    Date.now(),
  );
  const slots: number[] = [];
  const names: string[] = [];
  for (let start = month; start < end; start += DAY) {
    slots.push(start);
    names.push(dayName(start));
  }
  return { slots, names };
}

/**
 * The hours of the day.
 * @returns the slots, `00:00` to `23:00`
 */
export function hourSlots(): UsageSlots {
  const slots: number[] = [];
  const names: string[] = [];
  for (let hour = 0; hour < 24; hour++) {
    slots.push(hour);
    names.push(`${String(hour).padStart(2, '0')}:00`);
  }
  return { slots, names };
}

/**
 * The requests served and refused in each of the last twelve months, the
 * months without a request included.
 * @param months - the months with a request, the newest first
 * @returns the series, the oldest month first
 */
export function monthSeries(months: readonly UsagePeriod[]): UsageSeries {
  const { slots, names } = monthSlots(months[0]?.start ?? 0);
  return { slots, names, groups: seriesOf(slots, byStart(months)) };
}

/**
 * The requests served and refused on each day of a month, up to its last day
 * or to today.
 * @param month - the month's start, in unix milliseconds, UTC
 * @param days - the days with a request
 * @returns the series
 */
export function daySeries(
  month: number,
  days: readonly UsagePeriod[],
): UsageSeries {
  const { slots, names } = daySlots(month);
  return { slots, names, groups: seriesOf(slots, byStart(days)) };
}

/**
 * The requests served and refused in each hour of the day, over a month.
 * @param hours - the hours with a request, `00` to `23`
 * @returns the series
 */
export function hourSeries(hours: readonly UsageGroup[]): UsageSeries {
  const counts = new Map<number, UsageCounts>();
  for (const hour of hours) counts.set(Number(hour.key), hour);
  const { slots, names } = hourSlots();
  return { slots, names, groups: seriesOf(slots, counts) };
}

function byStart(periods: readonly UsagePeriod[]): Map<number, UsageCounts> {
  const counts = new Map<number, UsageCounts>();
  for (const period of periods) counts.set(period.start, period);
  return counts;
}

function seriesOf(
  slots: readonly number[],
  counts: ReadonlyMap<number, UsageCounts>,
): ChartedGroup[] {
  const served = { key: 'served', requests: 0, counts: [] as number[] };
  const refused = { key: 'refused', requests: 0, counts: [] as number[] };
  for (const slot of slots) {
    const count = counts.get(slot);
    const refusedHere = count?.refused ?? 0;
    const servedHere = (count?.requests ?? 0) - refusedHere;
    served.counts.push(servedHere);
    served.requests += servedHere;
    refused.counts.push(refusedHere);
    refused.requests += refusedHere;
  }
  return [served, refused];
}
