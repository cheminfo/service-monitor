import { tmpdir } from 'node:os';

import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import type { DeclaredJob } from '../jobs/jobRows.ts';
import type { ServiceMonitorPluginOptions } from '../plugin.ts';
import { serviceMonitorPlugin } from '../plugin.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type { JobsResponse, MonitorStatus } from '../types.ts';

import { openStore } from './fixtures.ts';

const JOBS: DeclaredJob[] = [
  {
    id: 'sync',
    title: 'Sync with COD',
    what: 'Mirrors COD and indexes what changed.',
    schedule: { everyMs: 86_400_000 },
    atStart: false,
    startable: true,
    confirm: null,
  },
  {
    id: 'statistics',
    title: 'Compute the statistics',
    what: 'Counts what the index holds.',
    schedule: null,
    atStart: true,
    startable: false,
    confirm: null,
  },
];

/**
 * A ready instance serving the plugin over a store holding the jobs of the
 * `sync` process, closed when the calling test finishes.
 * @param options - the options that differ
 * @returns the instance and the store
 */
async function serve(options: Partial<ServiceMonitorPluginOptions> = {}) {
  const store: MonitorStore = await openStore();
  store.jobs.declare('sync', JOBS, Date.now());
  const fastify = Fastify();
  onTestFinished(() => fastify.close());
  await fastify.register(serviceMonitorPlugin, {
    store,
    dataDirectory: tmpdir(),
    ...options,
  });
  await fastify.ready();
  return { fastify, store };
}

test('the jobs are listed with their schedule, their last run and their next', async () => {
  const { fastify, store } = await serve();
  store.jobs.setNextAt('sync', 1_790_000_000_000);
  const response = await fastify.inject('/v1/monitor/jobs');
  const answer = response.json<JobsResponse>();
  const ids: string[] = [];
  for (const job of answer.jobs) ids.push(job.id);

  expect(response.statusCode).toBe(200);
  expect(ids).toStrictEqual(['sync', 'statistics']);
  expect([answer.jobs[0]?.schedule, answer.jobs[0]?.nextAt]).toStrictEqual([
    { everyMs: 86_400_000 },
    1_790_000_000_000,
  ]);
});

test('a job asked for is answered 202 with when, and asked again keeps the first asking and who asked', async () => {
  const { fastify, store } = await serve({
    jobRequester: (request) => request.headers['x-account']?.toString() ?? null,
  });
  const first = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/jobs/sync',
    headers: { 'x-account': 'writer' },
  });
  const again = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/jobs/sync',
    headers: { 'x-account': 'admin' },
  });

  expect(first.statusCode).toBe(202);
  expect(again.json()).toStrictEqual(first.json());
  expect(store.jobs.takeRequest('sync')).toStrictEqual({
    id: 'sync',
    requestedBy: 'writer',
  });
});

test('a job nobody declares is 404, one that only runs by itself 409', async () => {
  const { fastify } = await serve();
  const unknown = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/jobs/everything',
  });
  const scheduled = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/jobs/statistics',
  });

  expect([unknown.statusCode, unknown.json().message]).toStrictEqual([
    404,
    'No job is named "everything".',
  ]);
  expect([scheduled.statusCode, scheduled.json().message]).toStrictEqual([
    409,
    '"statistics" runs only by itself, and cannot be asked for.',
  ]);
});

test("asking for a job carries the host's route config, which a guard reads", async () => {
  const { fastify } = await serve({
    jobRequestConfig: { accountRole: 'write' },
    preHandler: (request, reply, done) => {
      const config = request.routeOptions.config as { accountRole?: string };
      if (config.accountRole === 'write' && !request.headers['x-writer']) {
        void reply.code(403).send({ message: 'write needed' });
        return;
      }
      done();
    },
  });
  const read = await fastify.inject('/v1/monitor/jobs');
  const refused = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/jobs/sync',
  });
  const allowed = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/jobs/sync',
    headers: { 'x-writer': '1' },
  });

  expect([
    read.statusCode,
    refused.statusCode,
    allowed.statusCode,
  ]).toStrictEqual([200, 403, 202]);
});

test('the status holds the jobs, and judges one its process left late', async () => {
  const { fastify, store } = await serve();
  store.jobs.setNextAt('sync', Date.now() - 3 * 3_600_000);
  const response = await fastify.inject('/v1/monitor/status');
  const status = response.json<MonitorStatus>();
  const late = status.checks.find((check) => check.id === 'job-sync-late');

  expect(status.jobs).toHaveLength(2);
  expect(late).toStrictEqual({
    id: 'job-sync-late',
    level: 'error',
    message:
      '"Sync with COD" was due 3 h ago and has not started: check that the sync process runs.',
  });
});
