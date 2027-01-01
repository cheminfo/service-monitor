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
import {
  ACCESS,
  EVERYONE,
  PROTON,
  WITH_PARTS,
} from '../../access/__tests__/accessFixtures.ts';
import type {
  AddressCheckResponse,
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
      key: '/v1/predict/proton spinus',
      route: '/v1/predict/proton',
      part: 'spinus',
      answered: { cache: 9 },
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
  part: 'spinus',
  path: '/v1/predict/proton',
  status: 200,
  address: '198.51.100.7',
  ruleId: 3,
  rule: { label: 'Lab', isToken: false },
  access: 'allowed',
  refusal: null,
  source: 'spinus',
  detail: { algorithm: 'spinus' },
  userAgent: null,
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
  expect(textsOf(host, '.monitor-scroll')[0]).toBe(
    'RouteRequestscachespinus4xx5xxMean time/v1/predict/protonspinus1290' +
      '2150ms',
  );
  expect(textsOf(host, '[data-testid="monitor-request"] td')).toStrictEqual([
    '14:03:02',
    'GET /v1/predict/protonspinusDetail{\n  "algorithm": "spinus"\n}',
    '200',
    '420ms',
    '198.51.100.7',
    'spinus',
    'Served Lab',
  ]);

  click(byText(host, '.monitor-link', '198.51.100.7'));
  await advance();

  expect(asked.at(-1)).toBe(`${BASE_PATH}/requests?address=198.51.100.7`);
  expect(asked.filter((one) => one.includes('/status'))).toStrictEqual([]);

  click(byText(host, '.monitor-link', '/v1/predict/proton'));
  await advance();

  expect(asked.at(-1)).toBe(
    `${BASE_PATH}/requests?address=198.51.100.7&route=%2Fv1%2Fpredict%2Fproton&part=spinus`,
  );
  expect(textsOf(host, '.monitor-note')).toContain(
    'Only /v1/predict/proton with spinus.',
  );
  expect(host.querySelector('[aria-label="Show the requests as"]')).toBeNull();
});

test('a host that draws a request offers a grid of cards, each with its picture', async () => {
  const refused: RequestEntry = {
    ...REQUEST,
    id: 42,
    status: 429,
    access: 'limited',
    refusal: 'limit',
    source: null,
    detail: null,
  };
  const { fetcher } = fakeMonitor((route) => {
    if (route === '/requests/stats') return STATS;
    return { requests: [REQUEST, refused], nextBefore: null };
  });
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={SECTIONS}
      section="requests"
      renderRequestPicture={(request) =>
        request.detail === null ? null : (
          <span className="picture">{String(request.detail.algorithm)}</span>
        )
      }
    />,
  );
  await advance();

  expect(textsOf(host, '[data-testid="monitor-request"]')).toHaveLength(2);
  expect(host.querySelector('[data-testid="monitor-request-card"]')).toBeNull();

  click(byText(host, 'button', 'Grid'));
  await advance();

  expect(host.querySelector('[data-testid="monitor-request"]')).toBeNull();
  expect(textsOf(host, '.picture')).toStrictEqual(['spinus']);
  expect(
    textsOf(host, '[data-testid="monitor-request-card"] > div'),
  ).toStrictEqual([
    'spinus',
    '14:03:02200420msspinus',
    'GET /v1/predict/protonspinus',
    '198.51.100.7',
    'Served Lab',
    'Detail{\n  "algorithm": "spinus"\n}',
    '',
    '14:03:02429420msunnamed',
    'GET /v1/predict/protonspinus',
    '198.51.100.7',
    'Over its limit Lab',
  ]);

  click(byText(host, 'button', 'Table'));
  await advance();

  expect(textsOf(host, '[data-testid="monitor-request"]')).toHaveLength(2);
});

test('the access tab says what the rules make of an address on each route, and starts a rule', async () => {
  const { limits } = EVERYONE.routes[0] ?? { limits: [] };
  const checked: AddressCheckResponse = {
    address: '203.0.113.9',
    routes: [
      {
        address: '203.0.113.9',
        route: PROTON,
        part: null,
        namedPart: null,
        needsToken: false,
        rule: EVERYONE,
        verdict: 'limit',
        limits,
        refusal: null,
        reason: 'Everyone is held to 5 requests every 5 min.',
        usage: [{ requests: 5, windowMs: 300_000, used: 2, endsAt: NOW }],
      },
      {
        address: '203.0.113.9',
        route: PROTON,
        part: 'nn',
        namedPart: null,
        needsToken: true,
        rule: EVERYONE,
        verdict: 'block',
        limits: [],
        refusal: 'tokenNeeded',
        reason: '"nn" needs a token.',
        usage: [],
      },
    ],
  };
  const { fetcher, asked } = fakeMonitor((route) =>
    route === '/access/decision'
      ? checked
      : route === '/access'
        ? WITH_PARTS
        : answerOf(route),
  );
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

  expect(textsOf(host, '.monitor-rule__name')).toStrictEqual([
    'Everyone',
    'Acme',
    'Lab',
  ]);
  expect(textsOf(host, '.monitor-note')).toContain(
    'No address sent a request.',
  );

  typeInto(
    host.querySelector('[aria-label="Address to check"]'),
    ' 203.0.113.9 ',
  );
  await advance();
  click(byText(host, 'button', 'Check'));
  await advance();

  expect(asked.at(-1)).toBe(`${BASE_PATH}/access/decision?address=203.0.113.9`);
  expect(textsOf(host, '[data-testid="monitor-decision"] td')).toStrictEqual([
    PROTON,
    'nn',
    'Needs a token',
    '—',
    '"nn" needs a token.',
    PROTON,
    'any',
    'Limited',
    '2 of 5 / 5 min',
    'Everyone is held to 5 requests every 5 min.',
  ]);

  click(byText(host, 'button', 'Add addresses'));
  await advance();

  expect(textsOf(document, '.bp6-dialog .bp6-heading')).toStrictEqual([
    'Add a rule',
  ]);
});

test('a reader who may not change the rules sees them without the controls', async () => {
  const { fetcher } = fakeMonitor(answerOf);
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={SECTIONS}
      section="access"
    />,
  );
  await advance();

  expect(textsOf(host, '.monitor-rule__name')).toHaveLength(3);
  expect(textsOf(host, 'button')).not.toContain('Add addresses');
  expect(host.querySelector('[aria-label="Remove Lab"]')).toBeNull();
});

/**
 * What the routes the access tab reads answer when nothing was requested.
 * @param route - the route
 * @returns its answer
 */
function answerOf(route: string): unknown {
  if (route === '/access') return ACCESS;
  if (route === '/requests/refused') {
    return {
      from: ACCESS.from,
      to: ACCESS.to,
      bucket: 'hour',
      slots: [],
      totals: { requests: 0, addresses: 0 },
      byRefusal: [],
      addresses: [],
      total: 0,
      offset: 0,
    };
  }
  return { from: 0, to: NOW, addresses: [], total: 0, offset: 0 };
}
