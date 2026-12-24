import Fastify from 'fastify';
import { expect, test } from 'vitest';

import { serviceMonitorPlugin } from '../plugin.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import type { UsageMonthResponse, UsageResponse } from '../types.ts';

import { openStore } from './fixtures.ts';

test('the usage is answered by month, with the size and the referring host of the requests recorded', async () => {
  const store = await openStore();
  const fastify = Fastify();
  await fastify.register(serviceMonitorPlugin, {
    prefix: '/monitor',
    store,
    pruneIntervalMs: 0,
  });
  await fastify.register(async (scope) => {
    recordRequests(scope, { store, flushMs: 0 });
    scope.get('/hello', async () => 'hello');
  });
  const get = (url: string, headers = {}) => fastify.inject({ url, headers });
  await get('/hello', { referer: 'https://www.nmrium.org/demo?a=1' });
  await get('/hello', { origin: 'https://example.org' });
  await get('/hello', { referer: 'not an address' });
  const readMonths = async () => {
    const answer = await get('/monitor/usage');
    const { months } = answer.json<UsageResponse>();
    return months;
  };

  await expect.poll(readMonths).toMatchObject([{ requests: 3 }]);

  const [month] = await readMonths();
  const id = new Date(month?.start ?? 0).toISOString().slice(0, 7);
  const answer = await get(`/monitor/usage/${id}`);
  const usage = answer.json<UsageMonthResponse>();

  expect(usage.month.bytes).toBe(15);
  expect(usage.referrers.map(({ key }) => key)).toStrictEqual([
    '',
    'example.org',
    'www.nmrium.org',
  ]);

  const missing = await get('/monitor/usage/2001-02');

  expect(missing.statusCode).toBe(404);
  expect(missing.json<{ message: string }>().message).toBe(
    'No request came in 2001-02.',
  );

  const invalid = await get('/monitor/usage/2001-13');

  expect(invalid.statusCode).toBe(400);

  await fastify.close();
});
