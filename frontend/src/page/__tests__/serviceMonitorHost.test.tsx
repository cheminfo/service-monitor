// @vitest-environment jsdom
import { afterEach, beforeEach, expect, expectTypeOf, test, vi } from 'vitest';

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
} from '../../__tests__/fixtures.ts';
import type { ServiceMonitorProps } from '../ServiceMonitor.tsx';
import { ServiceMonitor } from '../ServiceMonitor.tsx';
import type { HostReading, HostSection } from '../hostSections.ts';
import type { MonitorSection } from '../sections.ts';
import { MONITOR_SECTIONS } from '../sections.ts';

type OwnSection = 'history' | 'database';

const EVERY_SECTION: readonly MonitorSection[] = [
  'logs',
  'usage',
  'processes',
  'access',
  'overview',
  'jobs',
  'requests',
];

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

/**
 * The host's own tabs: a history, and a database read by the host.
 * @param reading - how the reading of the database stands
 * @returns the tabs
 */
function ownSections(reading?: HostReading): Array<HostSection<OwnSection>> {
  return [
    { id: 'history', title: 'History', content: <h2>The week</h2> },
    { id: 'database', title: 'Database', content: <h2>The files</h2>, reading },
  ];
}

test("the host's own tabs come after the shared ones, whose order no host changes", () => {
  const { fetcher } = fakeMonitor(() => STATUS);
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sections={EVERY_SECTION}
      hostSections={ownSections()}
    />,
  );

  expect(textsOf(host, '[role="tab"]')).toStrictEqual([
    'Overview',
    'Requests',
    'Usage',
    'Access',
    'Jobs',
    'Processes',
    'Logs',
    'History',
    'Database',
  ]);
});

test("a tab of the host's own shows its content alone, and stops the status from being read", async () => {
  const { fetcher, asked } = fakeMonitor(() => STATUS);
  const sections: Array<MonitorSection | OwnSection> = [];
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      hostSections={ownSections()}
      onSectionChange={(section) => {
        sections.push(section);
      }}
    />,
  );
  await advance();

  click(byText(host, '[role="tab"]', 'History'));
  await advance(30_000);

  expect(sections).toStrictEqual(['history']);
  expect(textsOf(host, '[aria-selected="true"]')).toStrictEqual(['History']);
  expect(textsOf(host, 'h2')).toStrictEqual(['The week']);
  expect(host.querySelectorAll('.monitor-note')).toHaveLength(0);
  expect(host.querySelectorAll('.monitor-page__bar > button')).toHaveLength(0);
  expect(asked).toStrictEqual(['/v1/monitor/status']);
});

test("a host's reading is waited for, dated, refreshed and its failure said", () => {
  const { fetcher, asked } = fakeMonitor(() => STATUS);
  const reload = vi.fn<() => void>();
  const pageOf = (readAt: number | undefined, error: string | undefined) => (
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      section="database"
      hostSections={ownSections({ readAt, error, reload })}
    />
  );
  const { host, render } = mount(pageOf(undefined, undefined));

  expect(textsOf(host, '.monitor-note')).toStrictEqual(['Reading…']);
  expect(textsOf(host, 'h2')).toStrictEqual([]);
  expect(host.querySelectorAll('.bp6-spinner')).toHaveLength(1);

  render(pageOf(undefined, 'Sign in first'));

  expect(textsOf(host, '.bp6-callout')).toStrictEqual([
    'Database could not be readSign in first',
  ]);
  expect(host.querySelectorAll('.bp6-spinner')).toHaveLength(0);

  render(pageOf(NOW - 120_000, undefined));
  click(byText(host, 'button', 'Refresh'));

  expect(textsOf(host, '.monitor-note')).toStrictEqual(['Read 2 minutes ago.']);
  expect(textsOf(host, 'h2')).toStrictEqual(['The files']);
  expect(host.querySelectorAll('.bp6-callout')).toHaveLength(0);
  expect(reload).toHaveBeenCalledOnce();
  expect(asked).toStrictEqual([]);
});

test("a host's panel is under the machine in the overview, and below the other sections", async () => {
  const { fetcher } = fakeMonitor(() => STATUS);
  const { host } = mount(
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      fetcher={fetcher}
      sectionPanels={{ overview: <h2>Index</h2>, jobs: <h2>Queue</h2> }}
    />,
  );

  expect(textsOf(host, 'h2')).toStrictEqual([]);

  await advance();

  expect(textsOf(host, 'h2')).toStrictEqual(['Health', 'Machine', 'Index']);
  expect(
    textsOf(host, '.monitor-grid > .monitor-column:last-child h2'),
  ).toStrictEqual(['Machine', 'Index']);

  click(byText(host, '[role="tab"]', 'Jobs'));

  expect(textsOf(host, 'h2')).toStrictEqual(['Jobs', 'Queue']);

  click(byText(host, '[role="tab"]', 'Processes'));

  expect(textsOf(host, 'h2')).toStrictEqual(['Processes']);
});

test('without panels, the machine stands in the overview as the grid itself holds it', async () => {
  const { fetcher } = fakeMonitor(() => STATUS);
  const { host } = mount(
    <ServiceMonitor apiBasePath={BASE_PATH} fetcher={fetcher} />,
  );
  await advance();

  expect(textsOf(host, '.monitor-grid > .monitor-panel > h2')).toStrictEqual([
    'Machine',
  ]);
  expect(MONITOR_SECTIONS).toHaveLength(EVERY_SECTION.length);
});

test("the section's type holds the host's ids, and only them", () => {
  expectTypeOf<ServiceMonitorProps['section']>().toEqualTypeOf<
    MonitorSection | undefined
  >();
  expectTypeOf<ServiceMonitorProps<OwnSection>['section']>().toEqualTypeOf<
    MonitorSection | OwnSection | undefined
  >();

  const known = (
    <ServiceMonitor
      apiBasePath={BASE_PATH}
      section="history"
      hostSections={ownSections()}
    />
  );
  // @ts-expect-error -- a section neither the page nor the host has
  const unknown = <ServiceMonitor apiBasePath={BASE_PATH} section="history" />;

  expect([known.props.section, unknown.props.section]).toStrictEqual([
    'history',
    'history',
  ]);
});
