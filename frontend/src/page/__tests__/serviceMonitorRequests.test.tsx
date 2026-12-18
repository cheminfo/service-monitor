// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  mount,
  textsOf,
  typeInto,
  unmountAll,
} from '../../__tests__/dom.ts';
import { BASE_PATH, NOW, fakeMonitor } from '../../__tests__/fixtures.ts';
import type {
  AccessRangesResponse,
  RequestEntry,
  RequestStatsResponse,
} from '../../types.ts';
import { ServiceMonitor } from '../ServiceMonitor.tsx';

const HOUR = 3_600_000;
const SECTIONS = [
  'overview',
  'requests',
  'access',
  'jobs',
  'processes',
  'logs',
] as const;

const STATS: RequestStatsResponse = {
  from: NOW - 2 * HOUR,
  to: NOW,
  bucket: 'hour',
  slots: [NOW - 2 * HOUR, NOW - HOUR],
  totals: { requests: 12, clientErrors: 2, serverErrors: 1, durationMs: 600 },
  bySource: [
    {
      key: 'cache',
      counts: [4, 5],
      requests: 9,
      clientErrors: 0,
      serverErrors: 0,
      durationMs: 90,
    },
    {
      key: 'spinus',
      counts: [1, 2],
      requests: 3,
      clientErrors: 2,
      serverErrors: 1,
      durationMs: 510,
    },
  ],
  byAccess: [],
  byRoute: [
    {
      key: '/v1/predict/proton',
      counts: [5, 7],
      requests: 12,
      clientErrors: 2,
      serverErrors: 1,
      durationMs: 600,
    },
  ],
};

const REQUEST: RequestEntry = {
  id: 41,
  at: NOW - 5000,
  durationMs: 420,
  method: 'GET',
  route: '/v1/predict/proton',
  path: '/v1/predict/proton',
  status: 200,
  address: '198.51.100.7',
  rangeId: null,
  access: 'allowed',
  source: 'spinus',
  detail: { algorithm: 'spinus' },
  userAgent: null,
};

const ACCESS: AccessRangesResponse = {
  from: NOW - 7 * 24 * HOUR,
  to: NOW,
  settings: {
    mode: 'open',
    defaultLimit: { requests: 600, windowMs: HOUR, scope: 'address' },
    updatedAt: null,
    changedBy: null,
  },
  ranges: [
    {
      id: 3,
      cidr: '192.0.2.0/24',
      label: 'Scanner',
      policy: 'block',
      limit: null,
      note: '',
      expiresAt: null,
      createdAt: NOW - HOUR,
      updatedAt: NOW - HOUR,
      changedBy: 'alice',
      counts: {
        requests: 40,
        clientErrors: 40,
        serverErrors: 0,
        durationMs: 40,
        blocked: 40,
        limited: 0,
        addresses: 2,
        lastAt: NOW - 60_000,
      },
    },
  ],
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  unmountAll();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('the requests tab shows the totals, the sources, the routes and the latest requests; an address filters them', async () => {
  const { fetcher, asked } = fakeMonitor((route) => {
    if (route === '/requests/stats') return STATS;
    return { requests: [REQUEST], nextBefore: null };
  });
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={SECTIONS}
      section="requests"
    />,
  );
  await advance();

  expect(textsOf(host, '.bp6-tab')).toStrictEqual([
    'Overview',
    'Requests',
    'Access',
    'Jobs',
    'Processes',
    'Logs',
  ]);
  expect(textsOf(host, '.monitor-panel > .monitor-note')[0]).toBe(
    '12 requests, 2 client errors, 1 server errors, 50 ms on average.',
  );
  expect(textsOf(host, '.monitor-legend li')).toStrictEqual([
    'cache 9',
    'spinus 3',
  ]);
  expect(textsOf(host, '[data-testid="monitor-request"] td')).toStrictEqual([
    '14:03:02',
    'GET /v1/predict/protonDetail{\n  "algorithm": "spinus"\n}',
    '200',
    '420ms',
    '198.51.100.7',
    'spinus',
    'Served',
  ]);

  click(byText(host, '.monitor-link', '198.51.100.7'));
  await advance();

  expect(asked.at(-1)).toBe(`${BASE_PATH}/requests?address=198.51.100.7`);
  expect(asked.filter((one) => one.includes('/status'))).toStrictEqual([]);
});

test('the access tab lists the ranges and the settings; a reader allowed to adds a range', async () => {
  const posted: unknown[] = [];
  const { fetcher } = fakeMonitor((route, query) => {
    if (route === '/access') return ACCESS;
    if (route === '/requests/addresses') {
      return { from: 0, to: NOW, addresses: [] };
    }
    if (route === '/access/decision') {
      return {
        address: query.get('address'),
        range: null,
        verdict: 'limit',
        limit: ACCESS.settings.defaultLimit,
        reason:
          'No range names this address, so it is held to the default 600 requests every 1 h, per address.',
      };
    }
    posted.push(route);
    return { ...ACCESS.ranges[0], id: 4 };
  });
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={SECTIONS}
      section="access"
      canManageAccess
    />,
  );
  await advance();

  expect(textsOf(host, '[data-testid="monitor-range"] td')).toStrictEqual([
    '192.0.2.0/24',
    'Scanner',
    'Blocked',
    '—',
    'Never',
    '40',
    '40',
    '0',
    '2',
    '1 minute ago',
    '',
  ]);
  expect(textsOf(host, '.monitor-note')).toContain(
    'No address sent a request.',
  );

  typeInto(
    host.querySelector('[aria-label="Address to check"]'),
    '203.0.113.9',
  );
  await advance();
  click(byText(host, 'button', 'Check'));
  await advance();

  expect(
    host.querySelector('[data-testid="monitor-decision"]')?.textContent,
  ).toBe(
    'Limited No range names this address, so it is held to the default 600 requests every 1 h, per address.',
  );

  click(byText(host, 'button', 'Add a range'));
  await advance();

  expect(document.body.textContent).toContain('Add a range');
});

test('a reader who may not change the rules sees them in words, without the controls', async () => {
  const { fetcher } = fakeMonitor((route) =>
    route === '/access' ? ACCESS : { from: 0, to: NOW, addresses: [] },
  );
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={SECTIONS}
      section="access"
    />,
  );
  await advance();

  expect(textsOf(host, 'button')).not.toContain('Add a range');
  expect(host.querySelector('[aria-label="Remove 192.0.2.0/24"]')).toBeNull();
  expect(textsOf(host, '.monitor-note')[0]).toBe(
    'Every address no range names is served, at 600 / 1 h per address. Never changed.',
  );
});
