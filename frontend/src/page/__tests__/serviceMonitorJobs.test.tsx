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
import {
  BASE_PATH,
  NOW,
  STATUS,
  fakeMonitor,
  refusal,
} from '../../__tests__/fixtures.ts';
import type { JobView, MonitorStatus } from '../../types.ts';
import { ServiceMonitor } from '../ServiceMonitor.tsx';

const SYNC: JobView = {
  id: 'sync',
  role: 'sync',
  title: 'Sync with COD',
  what: 'Mirror COD and index what changed.',
  schedule: { everyMs: 86_400_000 },
  atStart: false,
  startable: true,
  confirm: null,
  declaredAt: NOW,
  nextAt: NOW + 3_600_000,
  requestedAt: null,
  requestedBy: null,
  running: null,
  last: null,
};

const WITH_JOBS: MonitorStatus = { ...STATUS, jobs: [SYNC] };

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

test('the jobs tab lists the jobs of the status; a reader allowed to runs one, and the status is read again', async () => {
  let reads = 0;
  const { fetcher, asked } = fakeMonitor((route) => {
    if (route === '/status') {
      reads++;
      return WITH_JOBS;
    }
    return { requestedAt: NOW };
  });
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      section="jobs"
      canStartJobs
    />,
  );
  await advance();

  expect(textsOf(host, 'h2')).toStrictEqual(['Jobs']);
  expect(
    textsOf(host, '[data-testid="monitor-job-sync"] strong'),
  ).toStrictEqual(['Sync with COD']);

  click(byText(host, 'button', 'Run now'));
  await advance();

  expect(asked).toContain(`${BASE_PATH}/jobs/sync`);
  expect(reads).toBe(2);
});

test('a reader not allowed to sees no button, and a request refused says why', async () => {
  const { fetcher } = fakeMonitor((route) =>
    route === '/status'
      ? WITH_JOBS
      : refusal(403, 'Writing needs the write role'),
  );
  const readOnly = mount(
    <ServiceMonitor apiBasePath={BASE_PATH} fetcher={fetcher} section="jobs" />,
  );
  await advance();

  expect(readOnly.host.querySelectorAll('button')).toHaveLength(1);

  readOnly.unmount();
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      section="jobs"
      canStartJobs
    />,
  );
  await advance();
  click(byText(host, 'button', 'Run now'));
  await advance();

  expect(textsOf(host, '.bp6-callout h5')).toStrictEqual([
    'The job was not asked for',
  ]);
  expect(host.querySelector('.bp6-callout')?.textContent).toContain(
    `${BASE_PATH}/jobs/sync answered 403: Writing needs the write role`,
  );
});
