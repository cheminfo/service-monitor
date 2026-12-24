// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  mount,
  textsOf,
  unmountAll,
} from '../../__tests__/dom.ts';
import { BASE_PATH, NOW, fakeMonitor } from '../../__tests__/fixtures.ts';
import { ServiceMonitor } from '../../page/ServiceMonitor.tsx';
import type {
  UsageCounts,
  UsageGroup,
  UsageMonthResponse,
  UsagePeriod,
} from '../../types.ts';

const DECEMBER = Date.UTC(2026, 11);
const NOVEMBER = Date.UTC(2026, 10);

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

test('the usage tab shows every month and the latest in detail, another when it is picked, its addresses in order', async () => {
  const { fetcher, asked } = fakeMonitor((route) => {
    if (route === '/usage') {
      return { months: [period(DECEMBER, 12), period(NOVEMBER, 34, 0)] };
    }
    return monthOf(route.endsWith('2026-12') ? DECEMBER : NOVEMBER);
  });
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={['overview', 'usage']}
      section="usage"
    />,
  );
  await advance();
  await advance();

  const months = textsOf(host, '[data-testid="monitor-usage-month"] td');

  expect(months.slice(0, 4)).toStrictEqual(['December 2026', '3', '2', '12']);
  // The time of a month read from the access log is not known.
  expect(months.at(-1)).toBe('–');
  expect(asked.at(-1)).toBe(`${BASE_PATH}/usage/2026-12`);

  click(byText(host, '.monitor-link', 'November 2026'));
  await advance();

  expect(asked.at(-1)).toBe(`${BASE_PATH}/usage/2026-11`);
  expect(keysOf(host)).toStrictEqual(['192.0.2.10', '192.0.2.9']);

  click(byText(host, '.monitor-sort', 'Address'));

  expect(keysOf(host)).toStrictEqual(['192.0.2.9', '192.0.2.10']);
});

function keysOf(host: HTMLElement): string[] {
  return textsOf(
    host,
    '[data-testid="monitor-usage-group"] .monitor-usage__key',
  );
}

function counts(requests: number, timed = requests): UsageCounts {
  return {
    requests,
    refused: 0,
    clientErrors: 0,
    serverErrors: 0,
    timed,
    durationMs: timed * 20,
    bytes: 2048,
    lastAt: DECEMBER,
  };
}

function period(start: number, requests: number, timed?: number): UsagePeriod {
  return { ...counts(requests, timed), start, addresses: 2, visits: 3 };
}

function monthOf(start: number): UsageMonthResponse {
  const addresses: UsageGroup[] = [
    { ...counts(9), key: '192.0.2.10' },
    { ...counts(3), key: '192.0.2.9' },
  ];
  return {
    month: period(start, 12),
    days: [period(start, 12)],
    hours: [{ ...counts(12), key: '07' }],
    routes: [],
    statuses: [],
    sources: [],
    addresses,
    agents: [],
    referrers: [],
  };
}
