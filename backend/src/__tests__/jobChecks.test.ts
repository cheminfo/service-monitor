import { expect, test } from 'vitest';

import { jobChecks } from '../health/jobChecks.ts';
import type { JobRunView, JobView } from '../jobTypes.ts';

const NOW = 1_790_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * A job as the routes answer it.
 * @param job - what differs from a daily sync that last succeeded
 * @returns the job
 */
function job(job: Partial<JobView> = {}): JobView {
  return {
    id: 'sync',
    role: 'sync',
    title: 'Sync',
    what: 'Syncs.',
    schedule: { everyMs: 24 * HOUR },
    atStart: false,
    startable: true,
    confirm: null,
    declaredAt: NOW - HOUR,
    nextAt: NOW + HOUR,
    requestedAt: null,
    requestedBy: null,
    running: null,
    last: run({}),
    ...job,
  };
}

/**
 * A run.
 * @param entry - what differs from one that succeeded an hour ago
 * @returns the run
 */
function run(entry: Partial<JobRunView>): JobRunView {
  return {
    id: 1,
    trigger: 'schedule',
    requestedBy: null,
    startedAt: NOW - 2 * HOUR,
    finishedAt: NOW - HOUR,
    status: 'succeeded',
    summary: null,
    ...entry,
  };
}

test('no jobs, no judgement; scheduled jobs on time, one that says so', () => {
  expect(jobChecks([], { now: NOW })).toStrictEqual([]);
  expect(jobChecks([job()], { now: NOW })).toStrictEqual([
    { id: 'jobs', level: 'ok', message: 'Every scheduled job runs on time.' },
  ]);
});

test('a job past its time, its process idle, is late; an error past two hours', () => {
  expect(
    jobChecks([job({ nextAt: NOW - 20 * MINUTE })], { now: NOW }),
  ).toStrictEqual([
    {
      id: 'job-sync-late',
      level: 'warning',
      message:
        '"Sync" was due 20 min ago and has not started: check that the sync process runs.',
    },
  ]);
  expect(
    jobChecks([job({ nextAt: NOW - 3 * HOUR })], { now: NOW })[0]?.level,
  ).toBe('error');
});

test('a job waiting for another of its process to end is not late', () => {
  const measures = job({
    id: 'measures',
    nextAt: null,
    running: run({ status: 'running', finishedAt: null }),
  });

  expect(
    jobChecks([job({ nextAt: NOW - 3 * HOUR }), measures], { now: NOW }),
  ).toStrictEqual([
    { id: 'jobs', level: 'ok', message: 'Every scheduled job runs on time.' },
  ]);
});

test('a job whose last run failed or was interrupted is said so, with why', () => {
  expect(
    jobChecks(
      [
        job({
          last: run({ status: 'failed', summary: 'rsync exited with 23' }),
        }),
        job({
          id: 'powder',
          title: 'Powder',
          last: run({ status: 'interrupted' }),
        }),
      ],
      { now: NOW },
    ),
  ).toStrictEqual([
    {
      id: 'job-sync-failed',
      level: 'warning',
      message: '"Sync" failed 1 h ago: rsync exited with 23.',
    },
    {
      id: 'job-powder-interrupted',
      level: 'warning',
      message: '"Powder" was interrupted 1 h ago.',
    },
  ]);
});

test('a job asked for that its idle process never took is said so', () => {
  expect(
    jobChecks([job({ requestedAt: NOW - 40 * MINUTE })], { now: NOW }),
  ).toStrictEqual([
    {
      id: 'job-sync-waits',
      level: 'warning',
      message:
        '"Sync" was asked for 40 min ago and has not started: check that the sync process runs.',
    },
  ]);
});
