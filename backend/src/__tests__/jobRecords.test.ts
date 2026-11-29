import { expect, test } from 'vitest';

import { KEPT_RUNS } from '../jobs/JobRecords.ts';
import type { DeclaredJob } from '../jobs/jobRows.ts';

import { openStore } from './fixtures.ts';

const AT = 1_790_000_000_000;
const WHERE = { requestedBy: null, hostname: 'host', pid: 7 };

/**
 * A job as a process declares it.
 * @param id - its id
 * @param job - what differs from a job run only on request
 * @returns the declaration
 */
function declared(id: string, job: Partial<DeclaredJob> = {}): DeclaredJob {
  return {
    id,
    title: `Run ${id}`,
    what: `Runs ${id}.`,
    schedule: null,
    atStart: false,
    startable: true,
    confirm: null,
    ...job,
  };
}

test('a process declares its jobs, in its order, and forgets those it no longer runs with their runs', async () => {
  const store = await openStore();
  store.jobs.declare(
    'sync',
    [
      declared('sync', { schedule: { everyMs: 86_400_000 }, atStart: true }),
      declared('measures', { confirm: 'It takes a day.' }),
      declared('statistics', { startable: false }),
    ],
    AT,
  );
  store.jobs.declare('server', [declared('reindex')], AT);
  store.jobs.setNextAt('sync', AT + 1000);
  const run = store.jobs.startRun(
    'statistics',
    { trigger: 'start', ...WHERE },
    AT,
  );
  store.jobs.finishRun(run, 'succeeded', 'done', AT + 5);

  store.jobs.declare(
    'sync',
    [declared('measures'), declared('sync', { title: 'Sync with COD' })],
    AT + 10,
  );
  const ids: string[] = [];
  for (const job of store.jobs.read()) ids.push(`${job.role}:${job.id}`);

  expect(ids).toStrictEqual(['server:reindex', 'sync:measures', 'sync:sync']);
  expect(store.jobs.read()[2]).toStrictEqual({
    id: 'sync',
    role: 'sync',
    title: 'Sync with COD',
    what: 'Runs sync.',
    schedule: null,
    atStart: false,
    startable: true,
    confirm: null,
    declaredAt: AT + 10,
    nextAt: AT + 1000,
    requestedAt: null,
    requestedBy: null,
    running: null,
    last: null,
  });
  expect(store.jobs.runsOf('statistics')).toStrictEqual([]);
});

test('a request keeps its first asking, and is taken once, the oldest first, by its own process only', async () => {
  const store = await openStore();
  store.jobs.declare('sync', [declared('sync'), declared('measures')], AT);
  store.jobs.declare('server', [declared('reindex')], AT);

  expect(store.jobs.request('measures', 'writer', AT + 1)).toStrictEqual({
    kind: 'requested',
    requestedAt: AT + 1,
  });
  expect(store.jobs.request('sync', null, AT + 2)).toStrictEqual({
    kind: 'requested',
    requestedAt: AT + 2,
  });
  expect(store.jobs.request('measures', 'admin', AT + 3)).toStrictEqual({
    kind: 'requested',
    requestedAt: AT + 1,
  });
  expect(store.jobs.takeRequest('server')).toBeUndefined();
  expect(store.jobs.takeRequest('sync')).toStrictEqual({
    id: 'measures',
    requestedBy: 'writer',
  });
  expect(store.jobs.takeRequest('sync')).toStrictEqual({
    id: 'sync',
    requestedBy: null,
  });
  expect(store.jobs.takeRequest('sync')).toBeUndefined();
});

test('a job nobody declares, or one that only runs by itself, cannot be asked for', async () => {
  const store = await openStore();
  store.jobs.declare(
    'sync',
    [declared('statistics', { startable: false })],
    AT,
  );

  expect(store.jobs.request('everything', 'writer', AT)).toStrictEqual({
    kind: 'unknown',
  });
  expect(store.jobs.request('statistics', 'writer', AT)).toStrictEqual({
    kind: 'not-startable',
  });
});

test('a run is read while it runs with its progress, then as the last that ended', async () => {
  const store = await openStore();
  store.jobs.declare('sync', [declared('sync')], AT);
  const id = store.jobs.startRun(
    'sync',
    { ...WHERE, trigger: 'request', requestedBy: 'writer' },
    AT,
  );
  store.jobs.progress(id, '200 entries read');
  const running = store.jobs.read()[0];
  store.jobs.finishRun(id, 'failed', 'rsync exited with 23', AT + 60_000);
  const ended = store.jobs.read()[0];

  expect([running?.running, running?.last]).toStrictEqual([
    {
      id,
      trigger: 'request',
      requestedBy: 'writer',
      startedAt: AT,
      finishedAt: null,
      status: 'running',
      summary: '200 entries read',
    },
    null,
  ]);
  expect([
    ended?.running,
    ended?.last?.status,
    ended?.last?.summary,
  ]).toStrictEqual([null, 'failed', 'rsync exited with 23']);
});

test("a process starting again marks its role's runs left running as interrupted, and no other role's", async () => {
  const store = await openStore();
  store.jobs.declare('sync', [declared('sync')], AT);
  store.jobs.declare('server', [declared('reindex')], AT);
  store.jobs.startRun('sync', { trigger: 'schedule', ...WHERE }, AT);
  store.jobs.startRun('reindex', { trigger: 'request', ...WHERE }, AT);

  expect(store.jobs.interruptRunning('sync', AT + 5)).toBe(1);

  const statuses: string[] = [];
  for (const job of store.jobs.read()) {
    statuses.push(`${job.id}:${job.running?.status ?? job.last?.status}`);
  }

  expect(statuses).toStrictEqual(['reindex:running', 'sync:interrupted']);
});

test('pruning keeps the last runs of each job, and none of a job nobody declares', async () => {
  const store = await openStore();
  store.jobs.declare('sync', [declared('sync')], AT);
  for (let index = 0; index < KEPT_RUNS + 3; index++) {
    const id = store.jobs.startRun(
      'sync',
      { trigger: 'schedule', ...WHERE },
      AT,
    );
    store.jobs.finishRun(id, 'succeeded', `run ${index}`, AT + index);
  }

  expect(store.jobs.prune()).toBe(3);
  expect(store.jobs.runsOf('sync', 1000)).toHaveLength(KEPT_RUNS);
  expect(store.jobs.runsOf('sync', 1)[0]?.summary).toBe(`run ${KEPT_RUNS + 2}`);

  store.jobs.declare('sync', [], AT);

  expect(store.jobs.read()).toStrictEqual([]);
  expect(store.jobs.runsOf('sync', 1000)).toStrictEqual([]);
});
