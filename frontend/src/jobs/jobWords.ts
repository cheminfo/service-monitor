import type { Intent } from '@blueprintjs/core';

import type { JobRunStatus, JobView } from '../types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * When a job runs, in words: `At start, then every 24 h`, `Daily at 03:00
 * UTC`, `On request`.
 * @param job - its schedule, and whether it runs at start
 * @param job.schedule - when it runs by itself
 * @param job.atStart - whether it runs each time its process starts
 * @returns the words
 */
export function scheduleWords(job: Pick<JobView, 'schedule' | 'atStart'>) {
  const { schedule, atStart } = job;
  if (schedule === null) return atStart ? 'At start' : 'On request';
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

function capitalize(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}
