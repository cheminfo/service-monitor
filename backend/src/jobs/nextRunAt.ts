import type { JobRunView, JobSchedule } from '../jobTypes.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * `HH:MM`, from 00:00 to 23:59.
 */
const DAILY_AT = /^(?<hours>[01]\d|2[0-3]):(?<minutes>[0-5]\d)$/;

/**
 * When a scheduled job starts next by itself, from its runs:
 *
 * - one that never ran, once its process has started, after the first delay
 *   of an `everyMs` schedule;
 * - one whose last run was interrupted, a restart having stopped it, at once,
 *   but only the first time: a job that keeps stopping its process waits as
 *   after a failure, so it cannot restart it in a loop;
 * - one whose last runs failed, after its retry delay, doubled at each
 *   further failure and never longer than its interval, or a day;
 * - otherwise its interval after its last run ended, or the first time of
 *   day after it ended: a day missed is run as soon as possible, and a run
 *   asked for just before the time of day is not run again just after.
 * @param schedule - when it runs; null for a job that runs only on request
 * @param runs - its runs that ended, the newest first
 * @param startedAt - when its process started, in unix milliseconds
 * @returns when it is due, in unix milliseconds; null when it never is
 */
export function nextRunAt(
  schedule: JobSchedule | null,
  runs: readonly JobRunView[],
  startedAt: number,
): number | null {
  if (schedule === null) return null;
  const last = runs[0];
  if (last === undefined) {
    return (
      startedAt + ('everyMs' in schedule ? (schedule.firstDelayMs ?? 0) : 0)
    );
  }
  const failures = failuresInARow(runs);
  if (failures === 1 && last.status === 'interrupted') return startedAt;
  if (failures > 0) {
    const longest = 'everyMs' in schedule ? schedule.everyMs : DAY;
    const retry =
      schedule.retryMs ??
      ('everyMs' in schedule ? Math.min(HOUR, longest) : HOUR);
    const wait = Math.min(longest, retry * 2 ** Math.min(failures - 1, 20));
    return (last.finishedAt ?? last.startedAt) + wait;
  }
  if ('everyMs' in schedule) {
    return (last.finishedAt ?? last.startedAt) + schedule.everyMs;
  }
  return nextTimeOfDay(schedule.dailyAt, last.finishedAt ?? last.startedAt);
}

/**
 * What is wrong with a schedule, for a process to refuse it at start.
 * @param schedule - the schedule
 * @returns the problem, or null when there is none
 */
export function scheduleProblem(schedule: JobSchedule): string | null {
  if ('everyMs' in schedule) {
    if (!(schedule.everyMs > 0) || !Number.isFinite(schedule.everyMs)) {
      return `everyMs must be a positive number of milliseconds, not ${schedule.everyMs}`;
    }
    if (schedule.firstDelayMs !== undefined && !(schedule.firstDelayMs >= 0)) {
      return `firstDelayMs must not be negative, not ${schedule.firstDelayMs}`;
    }
  } else if (!DAILY_AT.test(schedule.dailyAt)) {
    return `dailyAt must be HH:MM in UTC, not "${schedule.dailyAt}"`;
  }
  if (schedule.retryMs !== undefined && !(schedule.retryMs > 0)) {
    return `retryMs must be a positive number of milliseconds, not ${schedule.retryMs}`;
  }
  return null;
}

/**
 * The first instant at a time of day strictly after another.
 * @param dailyAt - `HH:MM`, in UTC
 * @param after - the instant, in unix milliseconds
 * @returns the instant, in unix milliseconds
 */
export function nextTimeOfDay(dailyAt: string, after: number): number {
  const groups = DAILY_AT.exec(dailyAt)?.groups;
  if (groups === undefined) {
    throw new Error(`dailyAt must be HH:MM in UTC, not "${dailyAt}"`);
  }
  const date = new Date(after);
  const candidate = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    Number(groups.hours),
    Number(groups.minutes),
  );
  return candidate > after ? candidate : candidate + DAY;
}

/**
 * How many of the last runs in a row failed or were interrupted.
 * @param runs - the runs that ended, the newest first
 * @returns how many, up to the last that succeeded
 */
function failuresInARow(runs: readonly JobRunView[]): number {
  let count = 0;
  for (const run of runs) {
    if (run.status === 'succeeded') break;
    count++;
  }
  return count;
}
