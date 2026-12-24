import type {
  RequestBucket,
  RequestGroup,
  RequestStatsResponse,
} from '../types.ts';

const DAY = 86_400_000;

/**
 * The periods a reader picks from.
 */
export type PeriodId = 'day' | 'week' | 'month' | 'year';

/**
 * The periods, the shortest first, as a segmented control lists them.
 */
export const PERIODS: Array<{ value: PeriodId; label: string }> = [
  { value: 'day', label: '24 h' },
  { value: 'week', label: '7 days' },
  { value: 'month', label: '30 days' },
  { value: 'year', label: '1 year' },
];

const SPANS: Readonly<Record<PeriodId, number>> = {
  day: DAY,
  week: 7 * DAY,
  month: 30 * DAY,
  year: 365 * DAY,
};

/**
 * A period, in unix milliseconds.
 */
export interface PeriodBounds {
  from: number;
  to: number;
}

/**
 * The bounds of a period ending now.
 * @param id - the period
 * @param now - the current instant, in unix milliseconds
 * @returns its start and its end, in unix milliseconds
 */
export function periodBounds(id: PeriodId, now: number): PeriodBounds {
  return { from: now - SPANS[id], to: now };
}

const HOUR_LABEL = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const DAY_HOUR_LABEL = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// The days are cut in UTC, so a day is named as UTC names it.
const DAY_LABEL = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/**
 * What the chart calls each slot: the hour within one day, the day and the
 * hour over several, the day alone by the day.
 * @param slots - each slot's start, in unix milliseconds
 * @param bucket - how long a slot lasts
 * @returns one label per slot
 */
export function slotLabels(
  slots: readonly number[],
  bucket: RequestBucket,
): string[] {
  const first = slots[0] ?? 0;
  const last = slots.at(-1) ?? 0;
  const format =
    bucket === 'day'
      ? DAY_LABEL
      : last - first < DAY
        ? HOUR_LABEL
        : DAY_HOUR_LABEL;
  const labels = new Array<string>(slots.length);
  for (let index = 0; index < slots.length; index++) {
    labels[index] = format.format(slots[index]);
  }
  return labels;
}

/**
 * What a group is called: a source or an access, or the requests whose
 * service named no source.
 * @param key - the group's key
 * @returns its name
 */
export function groupName(key: string): string {
  return key === '' ? 'unnamed' : key;
}

/**
 * The key of every group.
 * @param groups - the groups
 * @returns their keys, in their order
 */
export function keysOf(groups: readonly RequestGroup[]): string[] {
  const keys = new Array<string>(groups.length);
  for (let index = 0; index < groups.length; index++) {
    keys[index] = (groups[index] as RequestGroup).key;
  }
  return keys;
}

/**
 * The sources with a column of their own in the table of the routes, the
 * busiest first.
 * @param stats - the statistics
 * @returns their keys; none when the service names no source
 */
export function sourceColumns(
  stats: Pick<RequestStatsResponse, 'bySource'>,
): string[] {
  const keys = keysOf(stats.bySource);
  return keys.length === 1 && keys[0] === '' ? [] : keys;
}

/**
 * The mean time a group of requests took to answer.
 * @param group - the requests
 * @param group.requests - how many
 * @param group.durationMs - the time they took, summed
 * @returns it, in milliseconds; 0 when there is none
 */
export function meanDuration(
  group: Pick<RequestGroup, 'requests' | 'durationMs'>,
): number {
  return group.requests === 0 ? 0 : group.durationMs / group.requests;
}
