// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  textsOf,
  unmountAll,
} from '../../__tests__/dom.ts';
import { NOW } from '../../__tests__/fixtures.ts';

import { ACCESS, ACME, EVERYONE, LAB } from './accessFixtures.ts';
import { openPanel } from './openPanel.tsx';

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

test('the graph draws every rule at once: who, each line, and what it gives', async () => {
  const { host } = await openPanel();

  expect(host.querySelector('[data-testid="monitor-graph"]')).toBeNull();

  click(byText(host, 'button', 'Graph'));
  await advance();

  expect(host.querySelector('[data-testid="monitor-rule"]')).toBeNull();
  expect(textsOf(host, '.monitor-graph__box--request')).toStrictEqual([
    'Request1,340 in the period',
  ]);
  expect(textsOf(host, '[data-testid="monitor-graph-rule"]')).toStrictEqual([
    'Everyone #1Whoever no other rule names1,300 req · 1,200 refused',
    'Acme #4203.0.113.9/320 req',
    'Lab #3192.0.2.0/24 and 1 more40 req · 5 refused',
  ]);
  expect(textsOf(host, '.monitor-graph .bp6-tag')).toStrictEqual([
    '5 / 5 min · 20 / 24 h',
    '100 / 1 h',
    'Refused',
    'Unlimited',
  ]);
  // A rule's link is as thick as its share of the requests.
  expect(strokeWidths(host)).toStrictEqual(['9.5', '1.5', '2.9']);

  click(byText(host, '.monitor-graph button', 'Lab'));
  await advance();

  expect(
    host.querySelector('.monitor-graph__box--selected .monitor-rule__name')
      ?.textContent,
  ).toBe('Lab');

  click(host.querySelector('[aria-label="Change Lab"]'));
  await advance();

  expect(textsOf(document, '.bp6-dialog .bp6-heading')).toStrictEqual([
    'Change Lab',
  ]);

  click(byText(host, 'button', 'Table'));
  await advance();

  expect(host.querySelectorAll('[data-testid="monitor-rule"]')).toHaveLength(3);
});

test('a disabled rule is faded and its links dashed; a reader who may not change it gets no button', async () => {
  const disabled = { ...LAB, disabled: true };
  const { host } = await openPanel({
    canManage: false,
    access: { ...ACCESS, rules: [ACME, disabled, EVERYONE] },
  });
  click(byText(host, 'button', 'Graph'));
  await advance();

  expect(
    textsOf(host, '.monitor-graph__box--off .monitor-graph__text'),
  ).toStrictEqual([
    'Lab #3',
    '192.0.2.0/24 and 1 more',
    '40 req · 5 refused',
    'proton',
    'Refused',
    'Everything else',
    'Unlimited',
  ]);
  expect(host.querySelectorAll('[aria-label^="Change "]')).toHaveLength(0);

  const dashed = [
    ...host.querySelectorAll<SVGPathElement>('.monitor-graph__link'),
  ].filter((link) => link.style.strokeDasharray === '4 3');

  expect(dashed).toHaveLength(5);
});

/**
 * The width of each link into a rule, to one decimal.
 * @param host - the panel
 * @returns the widths, in the order of the rules
 */
function strokeWidths(host: HTMLElement): string[] {
  const widths: string[] = [];
  for (const link of host.querySelectorAll<SVGPathElement>(
    '.monitor-graph__link',
  )) {
    const width = link.style.strokeWidth;
    if (width !== '') widths.push(Number(width).toFixed(1));
  }
  return widths;
}
