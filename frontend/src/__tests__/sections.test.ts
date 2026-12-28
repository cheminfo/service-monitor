import { expect, test } from 'vitest';

import {
  ALL_MONITOR_SECTIONS,
  DEFAULT_MONITOR_SECTIONS,
  MONITOR_SECTIONS,
  isMonitorSection,
  readsStatus,
} from '../page/sections.ts';

test('the tabs list the overview, the requests, the usage, the access, the jobs, the processes and the logs, in that order', () => {
  expect(MONITOR_SECTIONS.map((section) => section.id)).toStrictEqual([
    'overview',
    'requests',
    'usage',
    'access',
    'jobs',
    'processes',
    'logs',
  ]);
});

test('a host that names no section keeps the four it had before requests were recorded', () => {
  expect(DEFAULT_MONITOR_SECTIONS).toStrictEqual([
    'overview',
    'jobs',
    'processes',
    'logs',
  ]);
});

test('only the overview, the jobs and the processes read the status', () => {
  expect(MONITOR_SECTIONS.map(({ id }) => readsStatus(id))).toStrictEqual([
    true,
    false,
    false,
    false,
    true,
    true,
    false,
  ]);
});

test('only a section the page has is read from an address', () => {
  expect(
    ['logs', 'overview', 'history', '', undefined].map(isMonitorSection),
  ).toStrictEqual([true, true, false, false, false]);
});

test('a host that records its requests and runs jobs offers all seven, in the order of the tabs', () => {
  const ids: string[] = [];
  for (const { id } of MONITOR_SECTIONS) ids.push(id);

  expect(ALL_MONITOR_SECTIONS).toStrictEqual(ids);
});
