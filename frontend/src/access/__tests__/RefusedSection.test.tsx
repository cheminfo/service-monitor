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
import {
  BASE_PATH,
  NOW,
  fakeMonitor,
  refusal,
} from '../../__tests__/fixtures.ts';
import { createMonitorClient } from '../../apiClient.ts';
import { RefusedSection } from '../RefusedSection.tsx';

import { fieldOf } from './openPanel.tsx';
import { REFUSALS } from './refusalFixtures.ts';

const ROUTE = `${BASE_PATH}/requests/refused?from=0&to=${NOW}`;
const SORTED = 'sort=refused&order=desc';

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

test('the export reads every address refused that matches the search', async () => {
  const { host, asked } = await open();
  typeInto(fieldOf('Search the refused addresses'), 'refused:>10');
  await advance(300);
  click(byText(host, 'button', 'Export'));
  await advance();

  expect(asked.at(-1)).toBe(`${ROUTE}&q=refused%3A%3E10&${SORTED}&limit=50000`);

  const first = new Date(NOW - 2 * 3_600_000).toISOString();
  const last = new Date(NOW - 60_000).toISOString();

  expect(
    document
      .querySelector<HTMLTextAreaElement>('.delimited-text textarea')
      ?.value.split('\n'),
  ).toStrictEqual([
    'Address,Rule,Refused,Why,In its busiest hour,Served,First,Last',
    `198.51.100.7,Everyone,1200,Over its limit 1200,1000,120,${first},${last}`,
    `192.0.2.8,#3,50,"Over its limit 10, Address refused 40",50,0,${first},${first}`,
  ]);
});

test('an export that fails says why, and opens nothing', async () => {
  const { host } = await open();
  click(byText(host, 'button', 'Export'));
  await advance();

  expect(textsOf(host, '[role="alert"]')).toStrictEqual([
    `The rows were not read: ${ROUTE}&${SORTED}&limit=50000 answered 503: The store is busy`,
  ]);
  expect(document.querySelector('.delimited-text')).toBeNull();
});

test('a search that matches no address says so, and keeps the totals', async () => {
  const { host } = await open();
  typeInto(fieldOf('Search the refused addresses'), 'nowhere');
  await advance(300);

  expect(textsOf(host, '.monitor-note')).toStrictEqual([
    '1,250 requests refused, from 2 addresses.',
    'Point at the chart to read a slot.',
    'No address matches.',
  ]);
  expect(textsOf(host, '[data-testid="monitor-refused"]')).toStrictEqual([]);
});

async function open() {
  const { fetcher, asked } = fakeMonitor((_route, url) => {
    const address = String(url);
    if (address.includes('nowhere')) {
      return { ...REFUSALS, addresses: [], total: 0 };
    }
    if (address.includes('limit=50000') && !address.includes('q=')) {
      return refusal(503, 'The store is busy');
    }
    return REFUSALS;
  });
  const client = createMonitorClient(BASE_PATH, fetcher);
  const { host } = mount(
    <RefusedSection
      client={client}
      rules={[]}
      bounds={{ from: 0, to: NOW }}
      selection={undefined}
      onSelect={vi.fn()}
    />,
  );
  await advance();
  return { host, asked };
}
