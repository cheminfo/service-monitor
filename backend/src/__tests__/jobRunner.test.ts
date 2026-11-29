import { expect, onTestFinished, test, vi } from 'vitest';

import type { Heartbeat } from '../heartbeat.ts';
import type { JobDefinition, JobRunnerOptions } from '../jobs/jobDefinition.ts';
import { startJobRunner } from '../jobs/startJobRunner.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';

const DAY = 86_400_000;

/** A store a runner refused at start never reaches. */
const NEVER_OPENS = new Promise<MonitorStore>(() => {
  // Never settles.
});

/**
 * A runner over a store, stopped when the calling test finishes.
 * @param store - the store
 * @param options - what differs from a runner of the `sync` role
 * @returns the runner
 */
function run(store: MonitorStore, options: Partial<JobRunnerOptions>) {
  const runner = startJobRunner({
    store,
    role: 'sync',
    jobs: [],
    pollMs: 10,
    ...options,
  });
  onTestFinished(() => runner.stop());
  return runner;
}

/**
 * A heartbeat that only keeps its activity, and counts its beats.
 * @returns it
 */
function heartbeatStub(): Heartbeat & { beats: number } {
  const heartbeat: Heartbeat & { beats: number } = {
    activity: {},
    beats: 0,
    beat: () => {
      heartbeat.beats++;
    },
    stop: () => undefined,
  };
  return heartbeat;
}

/**
 * Each run of every job, oldest first, as `job:trigger:status:summary`.
 * @param store - the store
 * @returns them
 */
function history(store: MonitorStore): string[] {
  const lines: string[] = [];
  for (const job of store.jobs.read()) {
    for (const entry of store.jobs.runsOf(job.id).toReversed()) {
      lines.push(
        `${job.id}:${entry.trigger}:${entry.status}:${entry.summary ?? ''}`,
      );
    }
  }
  return lines;
}

test('the jobs that run at start run first, in order, then a job that is due, which is then due again', async () => {
  const store = await openStore();
  const order: string[] = [];
  const job = (id: string, extra: Partial<JobDefinition>): JobDefinition => ({
    id,
    title: id,
    what: `${id}.`,
    run: async () => {
      order.push(id);
      return `${id} done`;
    },
    ...extra,
  });
  run(store, {
    jobs: [
      job('sync', { schedule: { everyMs: DAY } }),
      job('structures', { atStart: true }),
      job('measures', { atStart: true }),
    ],
  });

  await vi.waitFor(() => expect(order).toHaveLength(3));

  expect(order).toStrictEqual(['structures', 'measures', 'sync']);
  expect(history(store)).toStrictEqual([
    'sync:schedule:succeeded:sync done',
    'structures:start:succeeded:structures done',
    'measures:start:succeeded:measures done',
  ]);

  await vi.waitFor(() => {
    const sync = store.jobs.read().find((entry) => entry.id === 'sync');

    expect(sync?.nextAt).toBe((sync?.last?.finishedAt ?? 0) + DAY);
  });
});

test('a request is taken while the runner waits, and run with who asked; the heartbeat says what runs', async () => {
  const store = await openStore();
  const heartbeat = heartbeatStub();
  const seen: unknown[] = [];
  const gate = { open: () => undefined as void };
  const opened = new Promise<void>((resolve) => {
    gate.open = resolve;
  });
  run(store, {
    heartbeat,
    jobs: [
      {
        id: 'measures',
        title: 'Measure',
        what: 'Measures.',
        run: async ({ trigger, requestedBy, progress }) => {
          seen.push(trigger, requestedBy);
          progress('100 entries read');
          await opened;
          return '200 entries read';
        },
      },
    ],
  });
  await vi.waitFor(() => expect(heartbeat.activity.state).toBe('waiting'));
  store.jobs.request('measures', 'writer', Date.now());

  await vi.waitFor(() =>
    expect(heartbeat.activity.progress).toBe('100 entries read'),
  );

  expect([heartbeat.activity.state, heartbeat.activity.job]).toStrictEqual([
    'working',
    'measures',
  ]);
  expect(store.jobs.read()[0]?.running?.summary).toBe('100 entries read');

  gate.open();
  await vi.waitFor(() => expect(heartbeat.activity.state).toBe('waiting'));

  expect(seen).toStrictEqual(['request', 'writer']);
  expect(history(store)).toStrictEqual([
    'measures:request:succeeded:200 entries read',
  ]);
  expect(store.jobs.read()[0]?.requestedAt).toBeNull();
});

test('a job that throws, or says it failed, failed; the others still run', async () => {
  const store = await openStore();
  run(store, {
    jobs: [
      {
        id: 'rsync',
        title: 'Mirror',
        what: 'Mirrors.',
        atStart: true,
        run: async () => {
          throw new Error('rsync exited with 23');
        },
      },
      {
        id: 'index',
        title: 'Index',
        what: 'Indexes.',
        atStart: true,
        run: async () => ({ summary: '3 files unreadable', failed: true }),
      },
      {
        id: 'powder',
        title: 'Powder',
        what: 'Calculates.',
        atStart: true,
        run: async () => undefined,
      },
    ],
  });

  await vi.waitFor(() => expect(history(store)).toHaveLength(3));

  expect(history(store)).toStrictEqual([
    'rsync:start:failed:rsync exited with 23',
    'index:start:failed:3 files unreadable',
    'powder:start:succeeded:',
  ]);
});

test('a stopped runner tells the running job, which is then interrupted; started again, it resumes it at once', async () => {
  const store = await openStore();
  let runs = 0;
  const job: JobDefinition = {
    id: 'sync',
    title: 'Sync',
    what: 'Syncs.',
    schedule: { everyMs: DAY },
    run: ({ signal }) => {
      runs++;
      if (runs > 1) return Promise.resolve('resumed');
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('stopped')));
      });
    },
  };
  const first = startJobRunner({
    store,
    role: 'sync',
    jobs: [job],
    pollMs: 10,
  });
  await vi.waitFor(() => expect(runs).toBe(1));
  await first.stop();

  expect(history(store)).toStrictEqual(['sync:schedule:interrupted:stopped']);

  run(store, { jobs: [job] });
  await vi.waitFor(() => expect(runs).toBe(2));
  await vi.waitFor(() => expect(history(store)).toHaveLength(2));

  expect(history(store)[1]).toBe('sync:schedule:succeeded:resumed');
});

test("a restart marks the runs the previous process left running as interrupted, and keeps a job's own rule of when it is due", async () => {
  const store = await openStore();
  store.jobs.declare(
    'sync',
    [
      {
        id: 'import',
        title: 'Import',
        what: 'Imports.',
        schedule: null,
        atStart: false,
        startable: true,
        confirm: null,
      },
    ],
    Date.now(),
  );
  store.jobs.startRun(
    'import',
    { trigger: 'schedule', requestedBy: null, hostname: 'gone', pid: 1 },
    Date.now() - 1000,
  );
  const dueAt = vi.fn(() => Date.now() + DAY);
  run(store, {
    jobs: [
      {
        id: 'import',
        title: 'Import',
        what: 'Imports.',
        schedule: { everyMs: DAY },
        dueAt,
        run: async () => 'imported',
      },
    ],
  });

  await vi.waitFor(() => expect(dueAt).toHaveBeenCalled());

  expect(history(store)).toStrictEqual(['import:schedule:interrupted:']);
  expect(store.jobs.read()[0]?.nextAt).toBeGreaterThan(Date.now());
});

test('two jobs sharing an id, or a schedule that cannot be read, are refused at start', () => {
  const job: JobDefinition = {
    id: 'sync',
    title: 'Sync',
    what: 'Syncs.',
    run: async () => undefined,
  };

  expect(() =>
    startJobRunner({ store: NEVER_OPENS, role: 'sync', jobs: [job, job] }),
  ).toThrow('two jobs are named "sync"');
  expect(() =>
    startJobRunner({
      store: NEVER_OPENS,
      role: 'sync',
      jobs: [{ ...job, schedule: { dailyAt: '3am' } }],
    }),
  ).toThrow('job "sync": dailyAt must be HH:MM in UTC, not "3am"');
});
