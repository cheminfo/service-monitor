import { expect, test } from 'vitest';

import type { JobRunStatus, JobRunView } from '../jobTypes.ts';
import {
  nextRunAt,
  nextTimeOfDay,
  scheduleProblem,
} from '../jobs/nextRunAt.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const START = Date.UTC(2026, 10, 29, 12, 0);

/**
 * A run that ended.
 * @param status - how it went
 * @param finishedAt - when it ended, in unix milliseconds
 * @returns the run, started a minute before it ended
 */
function run(status: JobRunStatus, finishedAt: number): JobRunView {
  return {
    id: 1,
    trigger: 'schedule',
    requestedBy: null,
    startedAt: finishedAt - MINUTE,
    finishedAt,
    status,
    summary: null,
  };
}

test('a job that never ran is due once its process started, after its first delay', () => {
  expect(nextRunAt({ everyMs: DAY }, [], START)).toBe(START);
  expect(nextRunAt({ everyMs: DAY, firstDelayMs: 5 * MINUTE }, [], START)).toBe(
    START + 5 * MINUTE,
  );
  expect(nextRunAt({ dailyAt: '03:00' }, [], START)).toBe(START);
  expect(nextRunAt(null, [], START)).toBeNull();
});

test('a job that succeeded is due its interval after it ended', () => {
  const ended = START - 2 * HOUR;

  expect(nextRunAt({ everyMs: DAY }, [run('succeeded', ended)], START)).toBe(
    ended + DAY,
  );
});

test('a daily job is due at its time after its last run ended, at once when a day was missed', () => {
  const thisMorning = Date.UTC(2026, 10, 29, 3, 0, 10);
  const twoDaysAgo = Date.UTC(2026, 10, 27, 3, 0, 10);

  expect(
    nextRunAt({ dailyAt: '03:00' }, [run('succeeded', thisMorning)], START),
  ).toBe(Date.UTC(2026, 10, 30, 3, 0));
  expect(
    nextRunAt({ dailyAt: '03:00' }, [run('succeeded', twoDaysAgo)], START),
  ).toBe(Date.UTC(2026, 10, 28, 3, 0));
});

test('a job that failed is tried again after its retry, doubled at each failure and never past its interval', () => {
  const ended = START - MINUTE;
  const failed = (count: number) => {
    const runs: JobRunView[] = [];
    for (let index = 0; index < count; index++) runs.push(run('failed', ended));
    runs.push(run('succeeded', ended - DAY));
    return runs;
  };

  expect(nextRunAt({ everyMs: DAY }, failed(1), START)).toBe(ended + HOUR);
  expect(nextRunAt({ everyMs: DAY }, failed(3), START)).toBe(ended + 4 * HOUR);
  expect(nextRunAt({ everyMs: DAY }, failed(9), START)).toBe(ended + DAY);
  expect(nextRunAt({ everyMs: 10 * MINUTE }, failed(1), START)).toBe(
    ended + 10 * MINUTE,
  );
  expect(
    nextRunAt({ dailyAt: '03:00', retryMs: 5 * MINUTE }, failed(2), START),
  ).toBe(ended + 10 * MINUTE);
});

test('a run a restart stopped is resumed at once, but not one that keeps stopping its process', () => {
  const ended = START - MINUTE;

  expect(nextRunAt({ everyMs: DAY }, [run('interrupted', ended)], START)).toBe(
    START,
  );
  expect(
    nextRunAt(
      { everyMs: DAY },
      [run('interrupted', ended), run('interrupted', ended - HOUR)],
      START,
    ),
  ).toBe(ended + 2 * HOUR);
});

test('the time of day is the first one strictly after the instant', () => {
  const at = Date.UTC(2026, 10, 29, 3, 0);

  expect(nextTimeOfDay('03:00', at)).toBe(at + DAY);
  expect(nextTimeOfDay('03:01', at)).toBe(at + MINUTE);
  expect(nextTimeOfDay('00:00', at)).toBe(Date.UTC(2026, 10, 30, 0, 0));
  expect(() => nextTimeOfDay('3:00', at)).toThrow(
    'dailyAt must be HH:MM in UTC, not "3:00"',
  );
});

test('a schedule that cannot be read is refused with what is wrong', () => {
  expect(scheduleProblem({ everyMs: DAY, retryMs: HOUR })).toBeNull();
  expect(scheduleProblem({ dailyAt: '23:59' })).toBeNull();
  expect(scheduleProblem({ everyMs: 0 })).toBe(
    'everyMs must be a positive number of milliseconds, not 0',
  );
  expect(scheduleProblem({ everyMs: DAY, firstDelayMs: -1 })).toBe(
    'firstDelayMs must not be negative, not -1',
  );
  expect(scheduleProblem({ dailyAt: '24:00' })).toBe(
    'dailyAt must be HH:MM in UTC, not "24:00"',
  );
  expect(scheduleProblem({ dailyAt: '03:00', retryMs: 0 })).toBe(
    'retryMs must be a positive number of milliseconds, not 0',
  );
});
