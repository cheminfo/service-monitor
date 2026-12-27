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
import type { StatisticsMonthResponse } from '../../types.ts';
import { ServiceStatistics } from '../ServiceStatistics.tsx';

const OCTOBER = Date.UTC(2026, 9);
const SEPTEMBER = Date.UTC(2026, 8);
const ROUTE_NAMES = { '/v1/items': 'Searches' };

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

test('every month is totalled, the latest shown in detail until another is picked, with the named routes alone', async () => {
  const { fetcher, asked } = fakeMonitor((route) => {
    if (route === '/statistics') {
      return { months: [period(OCTOBER, 1200), period(SEPTEMBER, 34)] };
    }
    return monthOf(route.endsWith('2026-10') ? OCTOBER : SEPTEMBER);
  });
  const { host } = mount(
    <ServiceStatistics
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      note="The searches of the catalog."
      routeNames={ROUTE_NAMES}
    />,
  );
  await advance();
  await advance();

  expect(textsOf(host, '[data-testid="statistics-month"] td')).toStrictEqual([
    'October 2026',
    '3',
    '2',
    '1,200',
    'September 2026',
    '3',
    '2',
    '34',
  ]);
  expect(textsOf(host, '[data-testid="statistics-route"] td')).toStrictEqual([
    'Searches',
    '9',
  ]);
  expect(host.textContent).toContain('The searches of the catalog.');
  expect(asked).toStrictEqual([
    `${BASE_PATH}/statistics`,
    `${BASE_PATH}/statistics/2026-10`,
  ]);

  click(byText(host, '.monitor-link', 'September 2026'));
  await advance();

  expect(asked.at(-1)).toBe(`${BASE_PATH}/statistics/2026-09`);
});

test('a service nobody used yet says so, and a refusal is shown', async () => {
  const empty = fakeMonitor(() => ({ months: [] }));
  const { host } = mount(
    <ServiceStatistics apiBasePath={BASE_PATH} fetcher={empty.fetcher} />,
  );
  await advance();

  expect(host.textContent).toContain('No visit yet.');

  const refused = fakeMonitor(() =>
    Response.json({ message: 'Sign in first.' }, { status: 401 }),
  );
  const second = mount(
    <ServiceStatistics apiBasePath={BASE_PATH} fetcher={refused.fetcher} />,
  );
  await advance();

  expect(second.host.textContent).toContain('Sign in first.');
});

function period(start: number, requests: number) {
  return { start, visits: 3, visitors: 2, requests };
}

function monthOf(start: number): StatisticsMonthResponse {
  return {
    month: period(start, 12),
    days: [period(start, 12)],
    hours: [{ key: '07', requests: 12 }],
    routes: [
      { key: '/v1/items', requests: 9 },
      { key: '/v1/internal', requests: 3 },
    ],
  };
}
