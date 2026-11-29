// @vitest-environment jsdom
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { mount, unmountAll } from '../../__tests__/dom.ts';
import { NOW } from '../../__tests__/fixtures.ts';
import { visibleTexts } from '../../__tests__/markup.ts';
import type { JobView } from '../../types.ts';
import { JobsTable } from '../JobsTable.tsx';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const SYNC: JobView = {
  id: 'sync',
  role: 'sync',
  title: 'Sync with COD',
  what: 'Mirror COD and index what changed.',
  schedule: { everyMs: 24 * HOUR },
  atStart: false,
  startable: true,
  confirm: null,
  declaredAt: NOW - HOUR,
  nextAt: NOW + 3 * HOUR,
  requestedAt: null,
  requestedBy: null,
  running: null,
  last: {
    id: 3,
    trigger: 'request',
    requestedBy: 'writer',
    startedAt: NOW - 2 * HOUR - 80 * MINUTE,
    finishedAt: NOW - 2 * HOUR,
    status: 'succeeded',
    summary: '534593 indexed, 664 unreadable',
  },
};

const MEASURES: JobView = {
  ...SYNC,
  id: 'measures',
  title: 'Measure every entry again',
  what: 'Read the bonds, angles and torsions again.',
  schedule: null,
  atStart: true,
  confirm: 'It takes about a day.',
  nextAt: null,
  last: null,
  running: {
    id: 4,
    trigger: 'start',
    requestedBy: null,
    startedAt: NOW - 25 * MINUTE,
    finishedAt: null,
    status: 'running',
    summary: '200 entries read',
  },
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

test('with no job declared, there is a sentence and no table', () => {
  expect(renderToStaticMarkup(<JobsTable jobs={[]} now={NOW} />)).toBe(
    '<p class="monitor-note">No process runs jobs yet.</p>',
  );
});

test('every job is a row: what it does, where and when it runs, its last run and its next', () => {
  const html = renderToStaticMarkup(
    <JobsTable jobs={[SYNC, MEASURES]} now={NOW} />,
  );

  expect(visibleTexts(html)).toStrictEqual([
    'Job',
    'Runs in',
    'When',
    'Last run',
    'Next',
    'Sync with COD',
    'Mirror COD and index what changed.',
    'sync',
    'Every 24 h',
    'Done',
    '2 hours ago, took 1h 20m, asked by writer',
    '534593 indexed, 664 unreadable',
    'in 3 hours',
    'Measure every entry again',
    'Read the bonds, angles and torsions again.',
    'sync',
    'At start',
    'Never',
    'Running',
    'for 25m 00s',
    '200 entries read',
  ]);
});

test('a job asked for says by whom, and waits for its process', () => {
  const html = renderToStaticMarkup(
    <JobsTable
      jobs={[{ ...SYNC, requestedAt: NOW - MINUTE, requestedBy: 'admin' }]}
      now={NOW}
    />,
  );

  expect(visibleTexts(html).slice(-2)).toStrictEqual([
    'Asked for',
    '1 minute ago by admin; starts once sync is free',
  ]);
});

test('a reader allowed to runs a job now; a job running or asked for cannot be asked again', () => {
  const onStart = vi.fn();
  const view = mount(
    <JobsTable
      jobs={[SYNC, MEASURES, { ...SYNC, id: 'powder', startable: false }]}
      now={NOW}
      onStart={onStart}
    />,
  );
  const buttons = view.host.querySelectorAll('button');
  act(() => {
    buttons[0]?.click();
  });

  expect(buttons).toHaveLength(2);
  expect([buttons[0]?.disabled, buttons[1]?.disabled]).toStrictEqual([
    false,
    true,
  ]);
  expect(onStart).toHaveBeenCalledExactlyOnceWith('sync');
});
