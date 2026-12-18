import { expect, test } from 'vitest';

import {
  DEFAULT_MONITOR_SECTIONS,
  MONITOR_SECTIONS,
  isMonitorSection,
  readsStatus,
} from '../page/sections.ts';

test('the tabs list the overview, the requests, the access, the jobs, the processes and the logs, in that order', () => {
  expect(MONITOR_SECTIONS.map((section) => section.id)).toStrictEqual([
    'overview',
    'requests',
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
