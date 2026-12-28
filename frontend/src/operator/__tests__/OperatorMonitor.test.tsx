import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import type { HostSection } from '../../page/hostSections.ts';
import { OperatorMonitor } from '../OperatorMonitor.tsx';

import { lastDrawn } from './drawn.ts';

vi.mock('../../page/ServiceMonitor.tsx', () => import('./monitorStub.tsx'));

const BASE = '/v1/admin/monitor';

const HISTORY: Array<HostSection<'history'>> = [
  { id: 'history', title: 'History', content: null },
];

test('the page offers the seven sections, in a tag the end-to-end tests find it by', () => {
  const html = renderToStaticMarkup(<OperatorMonitor apiBasePath={BASE} />);

  expect(html).toBe(
    '<div data-testid="system-page"><p data-testid="service-monitor">own</p></div>',
  );
  expect(lastDrawn().apiBasePath).toBe(BASE);
  expect(lastDrawn().sections).toStrictEqual([
    'overview',
    'requests',
    'usage',
    'access',
    'jobs',
    'processes',
    'logs',
  ]);
});

test('the site gives the box the page sits in the class of its own layout', () => {
  const html = renderToStaticMarkup(
    <OperatorMonitor apiBasePath={BASE} className="admin-page" />,
  );

  expect(html).toBe(
    '<div class="admin-page" data-testid="system-page"><p data-testid="service-monitor">own</p></div>',
  );
});

test('an account that may not write is shown no button that changes something', () => {
  renderToStaticMarkup(<OperatorMonitor apiBasePath={BASE} />);

  expect(lastDrawn().canStartJobs).toBe(false);
  expect(lastDrawn().canManageAccess).toBe(false);
});

test('an account that may write is shown the Run now buttons and the rule controls', () => {
  renderToStaticMarkup(<OperatorMonitor apiBasePath={BASE} mayWrite />);

  expect(lastDrawn().canStartJobs).toBe(true);
  expect(lastDrawn().canManageAccess).toBe(true);
});

test('the host sets either control apart from what the account may do', () => {
  renderToStaticMarkup(
    <OperatorMonitor apiBasePath={BASE} mayWrite canStartJobs={false} />,
  );
  const jobsOff = lastDrawn();
  renderToStaticMarkup(<OperatorMonitor apiBasePath={BASE} canManageAccess />);
  const accessOn = lastDrawn();

  expect([jobsOff.canStartJobs, jobsOff.canManageAccess]).toStrictEqual([
    false,
    true,
  ]);
  expect([accessOn.canStartJobs, accessOn.canManageAccess]).toStrictEqual([
    false,
    true,
  ]);
});

test('the host gives the page the sections it has, its own tabs, panels and fetch', () => {
  const fetcher = vi.fn<typeof fetch>();
  const panel = <p>Indexing</p>;
  renderToStaticMarkup(
    <OperatorMonitor
      apiBasePath={BASE}
      fetcher={fetcher}
      refreshMs={2000}
      sections={['overview', 'logs']}
      hostSections={HISTORY}
      sectionPanels={{ overview: panel }}
    />,
  );

  const props = lastDrawn();

  expect(props.sections).toStrictEqual(['overview', 'logs']);
  expect(props.hostSections).toBe(HISTORY);
  expect(props.sectionPanels).toStrictEqual({ overview: panel });
  expect(props.fetcher).toBe(fetcher);
  expect(props.refreshMs).toBe(2000);
});

test('with no address to keep it in, the tabs keep the section themselves', () => {
  renderToStaticMarkup(<OperatorMonitor apiBasePath={BASE} section="logs" />);

  expect(lastDrawn().section).toBeUndefined();
  expect(lastDrawn().onSectionChange).toBeUndefined();
});

test('the address names the section, and the overview is the address that names none', () => {
  const shown: unknown[] = [];
  for (const named of ['requests', null, undefined, 'logs']) {
    renderToStaticMarkup(
      <OperatorMonitor
        apiBasePath={BASE}
        section={named}
        onSection={() => undefined}
      />,
    );
    shown.push(lastDrawn().section);
  }

  expect(shown).toStrictEqual(['requests', 'overview', 'overview', 'logs']);
});

test('an address naming a section the page does not offer opens the overview', () => {
  const shown: unknown[] = [];
  for (const named of ['history', 'requests', 'nonsense', '']) {
    renderToStaticMarkup(
      <OperatorMonitor
        apiBasePath={BASE}
        section={named}
        sections={['overview', 'logs']}
        onSection={() => undefined}
      />,
    );
    shown.push(lastDrawn().section);
  }

  expect(shown).toStrictEqual(['overview', 'overview', 'overview', 'overview']);
});

test('an address naming a tab of the host opens it', () => {
  renderToStaticMarkup(
    <OperatorMonitor
      apiBasePath={BASE}
      section="history"
      hostSections={HISTORY}
      onSection={() => undefined}
    />,
  );

  expect(lastDrawn().section).toBe('history');
});

test('a tab asked for is told to the address, the overview as none', () => {
  const asked: Array<string | null> = [];
  renderToStaticMarkup(
    <OperatorMonitor
      apiBasePath={BASE}
      hostSections={HISTORY}
      onSection={(section) => {
        asked.push(section);
      }}
    />,
  );
  const { onSectionChange } = lastDrawn();

  onSectionChange?.('requests');
  onSectionChange?.('overview');
  onSectionChange?.('history');

  expect(asked).toStrictEqual(['requests', null, 'history']);
});
