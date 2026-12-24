import { tmpdir } from 'node:os';

import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import type { ServerHealthOptions } from '../health/serverHealth.ts';
import { registerServerHealth } from '../health/serverHealth.ts';
import type { ServerHealth } from '../healthTypes.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore, requestRow } from './fixtures.ts';

const TOKEN = 'a-token-of-the-operator';
const HEADERS = { authorization: `Bearer ${TOKEN}` };
const MINUTE = 60_000;

async function serve(
  store: MonitorStore,
  options: Partial<ServerHealthOptions> = {},
) {
  const fastify = Fastify();
  onTestFinished(() => fastify.close());
  registerServerHealth(fastify, { store, ...options });
  return fastify;
}

test('without a token, it says ok and never opens the store', async () => {
  const fastify = Fastify();
  onTestFinished(() => fastify.close());
  registerServerHealth(fastify, {
    store: () => {
      throw new Error('the store was opened');
    },
    token: TOKEN,
  });
  const response = await fastify.inject('/health');

  expect(response.statusCode).toBe(200);
  expect(response.json()).toStrictEqual({ status: 'ok' });
});

test('a token that is not the one of the service is refused', async () => {
  const fastify = await serve(await openStore(), { token: TOKEN });
  const statusOf = async (authorization: string) => {
    const headers = { authorization };
    const response = await fastify.inject({ url: '/health', headers });
    return response.statusCode;
  };

  await expect(statusOf(`Bearer ${TOKEN}x`)).resolves.toBe(401);
  await expect(statusOf(TOKEN)).resolves.toBe(401);
  await expect(statusOf('')).resolves.toBe(401);
  await expect(statusOf(HEADERS.authorization)).resolves.toBe(200);
});

test.each([undefined, '', '  '])(
  'no token is taken when the one of the service is %j',
  async (token) => {
    const fastify = await serve(await openStore(), { token });
    const response = await fastify.inject({
      url: '/health',
      headers: { authorization: 'Bearer undefined' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
  },
);

test('it tells the machine, the processes and the requests, and nothing private', async () => {
  const store = await openStore();
  const now = Date.now();
  store.requests.insert([
    requestRow({ at: now }),
    requestRow({ at: now, status: 500 }),
    requestRow({ at: now - 5 * 60 * MINUTE }),
    requestRow({ at: now - 3 * 24 * 60 * MINUTE }),
  ]);
  store.writeProcess({
    role: 'server',
    pid: 7,
    hostname: 'secret-host',
    startedAt: now - MINUTE,
    updatedAt: now,
    intervalMs: 5000,
    memory: { rss: 3, heapUsed: 1, heapTotal: 2 },
    cpuPercent: 4,
    eventLoopDelayMs: 5,
    activity: { reading: 'a private sample' },
  });
  const fastify = await serve(store, {
    token: TOKEN,
    dataDirectory: tmpdir(),
    checks: () => [{ id: 'own', level: 'error', message: 'It is broken.' }],
  });

  const response = await fastify.inject({
    url: '/health',
    headers: HEADERS,
  });

  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body).not.toContain('a private sample');

  const health = response.json<ServerHealth>();

  expect(health.status).toBe('error');
  expect(health.checks).toContainEqual({
    id: 'own',
    level: 'error',
    message: 'It is broken.',
  });
  expect(health.host.disk.total).toBeGreaterThan(health.host.disk.available);
  expect(health.requests.lastHour.requests).toBe(2);
  expect(health.requests.lastHour.serverErrors).toBe(1);
  expect(health.requests.lastDay.requests).toBe(3);
  expect(health.processes).toStrictEqual([
    {
      role: 'server',
      pid: 7,
      startedAt: now - MINUTE,
      updatedAt: now,
      intervalMs: 5000,
      memory: { rss: 3, heapUsed: 1, heapTotal: 2 },
      cpuPercent: 4,
      eventLoopDelayMs: 5,
      stale: false,
    },
  ]);
});
