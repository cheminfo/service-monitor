import type { Intent } from '@blueprintjs/core';

import type { JobRunStatus, JobView } from '../types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * When a job runs, in words: `At start, then every 24 h`, `Daily at 03:00
 * UTC`, `On request`, or `When needed` for a job its process starts by a rule
 * of its own.
 * @param job - its schedule, whether it runs at start, and how else it starts
 * @param job.schedule - when it runs by itself
 * @param job.atStart - whether it runs each time its process starts
 * @param job.startable - whether an operator may start it; when it may not,
 *   and it has no schedule, its process starts it by a rule of its own
 * @param job.nextAt - when it starts by itself next: set without a schedule,
 *   its process starts it by a rule of its own
 * @returns the words
 */
export function scheduleWords(
  job: Pick<JobView, 'schedule' | 'atStart'> &
    Partial<Pick<JobView, 'startable' | 'nextAt'>>,
) {
  const { schedule, atStart, startable = true, nextAt = null } = job;
  if (schedule === null) {
    if (atStart) return 'At start';
    return startable && nextAt === null ? 'On request' : 'When needed';
  }
  const when =
    'everyMs' in schedule
      ? `every ${spellInterval(schedule.everyMs)}`
      : `daily at ${schedule.dailyAt} UTC`;
  return atStart ? `At start, then ${when}` : capitalize(when);
}

/**
 * An interval, in the largest unit it is a whole number of: `24 h`,
 * `15 min`, `7 days`.
 * @param ms - the interval, in milliseconds
 * @returns it
 */
export function spellInterval(ms: number): string {
  if (ms >= 2 * DAY && ms % DAY === 0) return `${ms / DAY} days`;
  if (ms >= HOUR && ms % HOUR === 0) return `${ms / HOUR} h`;
  if (ms >= MINUTE && ms % MINUTE === 0) return `${ms / MINUTE} min`;
  if (ms >= HOUR) return `${Math.round((ms / HOUR) * 10) / 10} h`;
  return `${Math.round(ms / 1000)} s`;
}

/**
 * How a run went, as its tag says it.
 */
export const RUN_TAGS: Readonly<
  Record<JobRunStatus, { text: string; intent: Intent }>
> = {
  running: { text: 'Running', intent: 'primary' },
  succeeded: { text: 'Done', intent: 'success' },
  failed: { text: 'Failed', intent: 'danger' },
  interrupted: { text: 'Interrupted', intent: 'warning' },
};

/**
 * A text with its first letter in capital.
 * @param text - the text
 * @returns it
 */
export function capitalize(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}
