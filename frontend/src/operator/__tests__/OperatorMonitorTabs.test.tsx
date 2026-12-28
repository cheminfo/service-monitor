import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { OperatorMonitor } from '../OperatorMonitor.tsx';

const TAB =
  /aria-selected="(?<selected>true|false)" class="bp6-tab"[^>]*>(?<title>[^<]+)<\/div>/g;

/**
 * The tabs of a monitor, with whether each is the one on show.
 * @param html - the monitor
 * @returns each tab's title, and whether it is selected
 */
function tabsOf(html: string): string[] {
  const tabs: string[] = [];
  for (const { groups } of html.matchAll(TAB)) {
    tabs.push(
      `${groups?.title}${groups?.selected === 'true' ? ' (selected)' : ''}`,
    );
  }
  return tabs;
}

test('every site has the same seven tabs, in the same order, on the overview', () => {
  const html = renderToStaticMarkup(
    <OperatorMonitor
      apiBasePath="/v1/admin/monitor"
      onSection={() => undefined}
    />,
  );

  expect(tabsOf(html)).toStrictEqual([
    'Overview (selected)',
    'Requests',
    'Usage',
    'Access',
    'Jobs',
    'Processes',
    'Logs',
  ]);
});

test('the section the address names is the tab on show', () => {
  const html = renderToStaticMarkup(
    <OperatorMonitor
      apiBasePath="/v1/admin/monitor"
      section="requests"
      onSection={() => undefined}
    />,
  );

  expect(tabsOf(html)).toStrictEqual([
    'Overview',
    'Requests (selected)',
    'Usage',
    'Access',
    'Jobs',
    'Processes',
    'Logs',
  ]);
});

test('a site that offers fewer sections shows fewer tabs, and an address naming another opens the overview', () => {
  const html = renderToStaticMarkup(
    <OperatorMonitor
      apiBasePath="/v1/admin/monitor"
      section="usage"
      sections={['overview', 'jobs', 'logs']}
      onSection={() => undefined}
    />,
  );

  expect(tabsOf(html)).toStrictEqual(['Overview (selected)', 'Jobs', 'Logs']);
});
