// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  mount,
  pick,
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
import type { RequestAddressesResponse } from '../../types.ts';
import { BusiestSection } from '../BusiestSection.tsx';

import { fieldOf } from './openPanel.tsx';

const ROUTE = `${BASE_PATH}/requests/addresses?from=0&to=${NOW}`;

const ANSWER: RequestAddressesResponse = {
  from: 0,
  to: NOW,
  addresses: [
    {
      address: '192.0.2.8',
      ruleId: null,
      requests: 1200,
      blocked: 3,
      limited: 2,
      clientErrors: 5,
      serverErrors: 1,
      durationMs: 10,
      lastAt: NOW,
    },
  ],
  total: 45,
  offset: 0,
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

test('the addresses are paged, ordered by a click on a head, and searched once typing stops', async () => {
  const { host, asked } = await open();

  expect(asked).toStrictEqual([`${ROUTE}&sort=requests&order=desc&limit=20`]);
  expect(textsOf(host, '.result-pager__summary')).toStrictEqual([
    '1–20 of 45 addresses',
  ]);

  click(host.querySelector('[aria-label="Next page"]'));
  await advance();

  expect(asked.at(-1)).toBe(
    `${ROUTE}&sort=requests&order=desc&offset=20&limit=20`,
  );

  // A name starts from the first letter, a figure from the most.
  click(byText(host, '.monitor-sort', 'Address'));
  await advance();

  expect(asked.at(-1)).toBe(`${ROUTE}&sort=address&order=asc&limit=20`);

  click(byText(host, '.monitor-sort', 'Address'));
  await advance();

  expect(asked.at(-1)).toBe(`${ROUTE}&sort=address&order=desc&limit=20`);

  pick(host.querySelector('[aria-label="Rows a page"]'), '100');
  await advance();

  expect(asked.at(-1)).toBe(`${ROUTE}&sort=address&order=desc&limit=100`);

  const count = asked.length;
  typeInto(fieldOf('Search the busiest addresses'), '47.82');
  await advance(200);

  expect(asked).toHaveLength(count);

  await advance(100);

  expect(asked.at(-1)).toBe(
    `${ROUTE}&q=47.82&sort=address&order=desc&limit=100`,
  );
});

test('the export reads every address that matches, as CSV', async () => {
  const { host, asked } = await open();

  click(byText(host, 'button', 'Export'));
  await advance();

  expect(asked.at(-1)).toBe(`${ROUTE}&sort=requests&order=desc&limit=50000`);
  expect(
    document.querySelector<HTMLTextAreaElement>('.delimited-text textarea')
      ?.value,
  ).toBe(
    `Address,Rule,Requests,Refused,Over limit,5xx,Last\n192.0.2.8,Everyone,1200,3,2,1,${new Date(NOW).toISOString()}`,
  );
});

test('a search that cannot be read says why, above the last answer', async () => {
  const { host } = await open();
  typeInto(fieldOf('Search the busiest addresses'), 'colour:red');
  await advance(300);

  expect(textsOf(host, '.bp6-callout')[0]).toContain(
    'Field colour does not exist in the schema',
  );
  expect(textsOf(host, '[data-testid="monitor-address"] code')).toStrictEqual([
    '192.0.2.8',
  ]);
});

async function open() {
  const { fetcher, asked } = fakeMonitor((_route, url) =>
    String(url).includes('colour')
      ? refusal(400, 'Field colour does not exist in the schema')
      : ANSWER,
  );
  const client = createMonitorClient(BASE_PATH, fetcher);
  const { host } = mount(
    <BusiestSection client={client} rules={[]} bounds={{ from: 0, to: NOW }} />,
  );
  await advance();
  return { host, asked };
}
