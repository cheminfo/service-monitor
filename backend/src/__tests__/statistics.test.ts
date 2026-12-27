import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import { serviceStatisticsPlugin } from '../statistics/statisticsPlugin.ts';

import { openStore, requestRow } from './fixtures.ts';

test('the statistics leave out the refused requests, and say nothing of who asked', async () => {
  const store = await openStore();
  const at = Date.UTC(2026, 8, 21, 10);
  store.requests.insert([
    requestRow({ at, route: '/v1/items', address: '192.0.2.1' }),
    requestRow({ at: at + 1, route: '/v1/items/:id', address: '192.0.2.1' }),
    requestRow({ at: at + 2, route: '/v1/items/:id', address: '192.0.2.2' }),
    requestRow({
      at: at + 3,
      route: '/v1/items',
      address: '192.0.2.2',
      access: 'limited',
      refusal: 'limit',
      status: 429,
    }),
    requestRow({
      at: at + 4,
      route: '/v1/closed',
      address: '192.0.2.2',
      access: 'blocked',
      refusal: 'blocked',
      status: 403,
    }),
  ]);
  const fastify = Fastify();
  onTestFinished(() => fastify.close());
  await fastify.register(serviceStatisticsPlugin, { prefix: '/v1', store });

  const month = {
    start: Date.UTC(2026, 8),
    visits: 2,
    visitors: 2,
    requests: 3,
  };
  const months = await fastify.inject('/v1/statistics');

  expect(months.json()).toStrictEqual({ months: [month] });

  const detail = await fastify.inject('/v1/statistics/2026-09');

  expect(detail.json()).toStrictEqual({
    month,
    days: [{ ...month, start: Date.UTC(2026, 8, 21) }],
    hours: [{ key: '10', requests: 3 }],
    routes: [
      { key: '/v1/items/:id', requests: 2 },
      { key: '/v1/items', requests: 1 },
    ],
  });

  const missing = await fastify.inject('/v1/statistics/2001-02');

  expect(missing.statusCode).toBe(404);

  const invalid = await fastify.inject('/v1/statistics/2001-13');

  expect(invalid.statusCode).toBe(400);
});
