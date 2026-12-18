import { tmpdir } from 'node:os';

import Fastify from 'fastify';
import { expect, onTestFinished, test } from 'vitest';

import { checkRange } from '../access/accessInput.ts';
import { guardAccess } from '../access/guardAccess.ts';
import { serviceMonitorPlugin } from '../plugin.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import { annotateRequest } from '../requests/requestState.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type { AccessRangeInput, AccessRangesResponse } from '../types.ts';

import { openStore } from './fixtures.ts';

/**
 * A ready instance whose `/api` routes are guarded and recorded, beside the
 * monitor's routes; closed when the calling test finishes.
 * @param store - the store
 * @returns the instance
 */
async function serve(store: MonitorStore) {
  const fastify = Fastify({ trustProxy: true });
  onTestFinished(() => fastify.close());
  await fastify.register(serviceMonitorPlugin, {
    prefix: '/v1/monitor',
    store,
    dataDirectory: tmpdir(),
    accessChanger: () => 'alice',
  });
  await fastify.register(
    async (scope) => {
      recordRequests(scope, { store, flushMs: 10 });
      await guardAccess(scope, {
        store,
        exempt: (request) => request.headers['x-operator'] === 'yes',
      });
      scope.get('/items/:id', async (request) => {
        annotateRequest(request, { source: 'cache' });
        annotateRequest(request, { detail: { took: 3 } });
        return { ok: true };
      });
    },
    { prefix: '/api' },
  );
  await fastify.ready();
  return fastify;
}

function addRange(store: MonitorStore, input: AccessRangeInput) {
  const checked = checkRange(input);
  if (typeof checked === 'string') throw new Error(checked);
  return store.access.write(checked, null, Date.now());
}

const from = (address: string, headers: Record<string, string> = {}) => ({
  method: 'GET' as const,
  url: '/api/items/7?full=1',
  headers: { 'x-forwarded-for': address, ...headers },
});

test('a blocked range is refused, a limited one past its limit', async () => {
  const store = await openStore();
  addRange(store, { cidr: '192.0.2.0/24', label: 'Scanner', policy: 'block' });
  addRange(store, {
    cidr: '198.51.100.0/24',
    label: 'Lab',
    policy: 'limit',
    limit: { requests: 2, windowMs: 60_000, scope: 'range' },
  });
  const fastify = await serve(store);

  const blocked = await fastify.inject(from('192.0.2.7'));

  expect(blocked.statusCode).toBe(403);
  expect(blocked.json<{ message: string }>().message).toBe(
    'Requests from 192.0.2.7 are refused: 192.0.2.0/24 (Scanner) is blocked. Ask the operator of this service for access.',
  );

  const statuses: number[] = [];
  for (const address of ['198.51.100.1', '198.51.100.2', '198.51.100.3']) {
    // eslint-disable-next-line no-await-in-loop -- the limit counts them in order
    const response = await fastify.inject(from(address));
    statuses.push(response.statusCode);
  }

  expect(statuses).toStrictEqual([200, 200, 429]);

  const limited = await fastify.inject(from('198.51.100.4'));

  expect(limited.headers['retry-after']).toBe('60');
  expect(limited.json<{ message: string }>().message).toBe(
    '198.51.100.4 sent more than 2 requests every minute, for the whole range, so this request was not answered. Try again in 60 s.',
  );

  const operator = await fastify.inject(
    from('192.0.2.7', { 'x-operator': 'yes' }),
  );

  expect(operator.statusCode).toBe(200);
});

test('every request is recorded with its range, its access and its source', async () => {
  const store = await openStore();
  addRange(store, { cidr: '192.0.2.0/24', label: 'Scanner', policy: 'block' });
  const fastify = await serve(store);
  await fastify.inject(from('203.0.113.5', { 'user-agent': 'curl/8.0' }));
  await fastify.inject(from('192.0.2.9'));
  await fastify.close();

  const { requests } = store.requests.page({});

  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({
    id: 2,
    route: '/api/items/:id',
    path: '/api/items/7',
    status: 403,
    address: '192.0.2.9',
    rangeId: 1,
    access: 'blocked',
    source: null,
    detail: null,
  });
  expect(requests[1]).toMatchObject({
    id: 1,
    method: 'GET',
    status: 200,
    address: '203.0.113.5',
    rangeId: null,
    access: 'allowed',
    source: 'cache',
    detail: { took: 3 },
    userAgent: 'curl/8.0',
  });
});

test('the monitor routes read the requests and change the rules', async () => {
  const store = await openStore();
  const fastify = await serve(store);

  const created = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/access/ranges',
    payload: { cidr: '203.0.113.9/24', label: 'Partner', policy: 'allow' },
  });

  expect(created.statusCode).toBe(201);
  expect(created.json()).toMatchObject({
    id: 1,
    cidr: '203.0.113.0/24',
    changedBy: 'alice',
  });

  const duplicate = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/access/ranges',
    payload: { cidr: '203.0.113.0/24', label: 'Again', policy: 'block' },
  });

  expect(duplicate.statusCode).toBe(409);

  await fastify.inject(from('203.0.113.5'));
  await fastify.inject(from('203.0.113.5'));
  await fastify.inject(from('192.0.2.1'));
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  });

  const accessResponse = await fastify.inject('/v1/monitor/access');
  const access = accessResponse.json<AccessRangesResponse>();

  expect(access.settings.mode).toBe('open');
  expect(access.ranges[0]?.counts).toMatchObject({
    requests: 2,
    addresses: 1,
    blocked: 0,
  });

  const addresses = await fastify.inject('/v1/monitor/requests/addresses');

  expect(
    addresses
      .json<{ addresses: Array<{ address: string; rangeId: number | null }> }>()
      .addresses.map(({ address, rangeId }) => [address, rangeId]),
  ).toStrictEqual([
    ['203.0.113.5', 1],
    ['192.0.2.1', null],
  ]);

  const rangeStats = await fastify.inject(
    '/v1/monitor/requests/stats?rangeId=1',
  );

  expect(
    rangeStats.json<{ totals: { requests: number } }>().totals.requests,
  ).toBe(2);

  const decision = await fastify.inject(
    '/v1/monitor/access/decision?address=203.0.113.200',
  );

  expect(decision.json<{ verdict: string }>().verdict).toBe('allow');

  const settings = await fastify.inject({
    method: 'PUT',
    url: '/v1/monitor/access/settings',
    payload: { mode: 'listed' },
  });

  expect(settings.json()).toMatchObject({ mode: 'listed', changedBy: 'alice' });

  const removed = await fastify.inject({
    method: 'DELETE',
    url: '/v1/monitor/access/ranges/1',
  });

  expect(removed.statusCode).toBe(204);

  const unlisted = await fastify.inject(from('203.0.113.5'));

  expect(unlisted.statusCode).toBe(403);
});
