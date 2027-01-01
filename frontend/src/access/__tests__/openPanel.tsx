import { advance, mount } from '../../__tests__/dom.ts';
import {
  BASE_PATH,
  NOW,
  fakeMonitor,
  refusal,
} from '../../__tests__/fixtures.ts';
import { createMonitorClient } from '../../apiClient.ts';
import type { AccessResponse } from '../../types.ts';
import { AccessPanel } from '../AccessPanel.tsx';

import { ACCESS, LAB, NIGHTLY } from './accessFixtures.ts';
import { REFUSALS } from './refusalFixtures.ts';

/**
 * The panel, open on the rules and the refusals of the fixtures.
 * @param options - what differs
 * @param options.canManage - whether the reader may change the rules
 * @param options.access - the rules
 * @param options.removal - the sentence a removal is refused with
 * @returns the element, what was asked and what was changed
 */
export async function openPanel(
  options: {
    canManage?: boolean;
    access?: AccessResponse;
    removal?: string;
  } = {},
) {
  const { canManage = true, access = ACCESS, removal } = options;
  const { fetcher, asked, changed } = fakeMonitor((route) => {
    if (route === '/access') return access;
    if (route === '/requests/refused') return REFUSALS;
    if (route === '/requests/addresses') {
      return { from: 0, to: NOW, addresses: [], total: 0, offset: 0 };
    }
    if (route === '/requests/stats') {
      return { slots: [], bucket: 'day', byAccess: [] };
    }
    if (route === '/access/rules') return { ...LAB, id: 9, label: 'Acme' };
    if (route.endsWith('/tokens')) {
      return { ...NIGHTLY, id: 9, label: 'Course', token: 'sat_secret' };
    }
    if (route.endsWith('/token')) return { token: 'sat_whole' };
    if (removal !== undefined) return refusal(409, removal);
    return {};
  });
  const client = createMonitorClient(BASE_PATH, fetcher);
  const { host } = mount(<AccessPanel client={client} canManage={canManage} />);
  await advance();
  return { host, asked, changed };
}

/**
 * The last field of a name: a dialog's, when one is open over the page.
 * @param name - its accessible name
 * @returns the field
 */
export function fieldOf(name: string): HTMLInputElement | null {
  return (
    [
      ...document.querySelectorAll<HTMLInputElement>(
        `[aria-label="${CSS.escape(name)}"]`,
      ),
    ].at(-1) ?? null
  );
}

/**
 * The select of a name.
 * @param name - its accessible name
 * @returns the select
 */
export function selectOf(name: string): HTMLSelectElement {
  const select = document.querySelector<HTMLSelectElement>(
    `select[aria-label="${CSS.escape(name)}"]`,
  );
  if (select === null) throw new Error(`no select is named "${name}"`);
  return select;
}
