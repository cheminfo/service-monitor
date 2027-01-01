// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  textsOf,
  typeInto,
  unmountAll,
} from '../../__tests__/dom.ts';
import { BASE_PATH, NOW } from '../../__tests__/fixtures.ts';
import type { AccessRuleView } from '../../types.ts';

import { EVERYONE, PROTON, WITH_PARTS } from './accessFixtures.ts';
import { openPanel } from './openPanel.tsx';

const DAY = 24 * 3_600_000;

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

test('a rule is listed with who it names, and a row for each route it limits', async () => {
  const { host } = await openPanel();
  const rules = [...host.querySelectorAll('[data-testid="monitor-rule"]')];

  expect(textsOf(host, '.monitor-rules th').slice(0, 10)).toStrictEqual([
    'Who',
    'Route',
    '1 min',
    '5 min',
    '15 min',
    '1 h',
    '6 h',
    '24 h',
    '7 days',
    '30 days',
  ]);
  expect(rules.map((rule) => textsOf(rule, 'td'))).toStrictEqual([
    [
      'Everyone #1Whoever no other rule names',
      'Every route',
      '·',
      '5',
      '·',
      '·',
      '·',
      '20',
      '·',
      '·',
      '1,300',
      '1,200',
      '41',
      '—',
      '',
    ],
    [
      'Acme #4203.0.113.9/32Counted all togetherEnds tomorrow',
      'proton',
      '·',
      '·',
      '·',
      '12 / 100',
      '·',
      '·',
      '·',
      '·',
      '0',
      '0',
      '0',
      '—',
      '',
    ],
    [
      'Lab #3192.0.2.0/24lab.example.org',
      'proton',
      'Refused',
      '40',
      '5',
      '2',
      '1 minute ago',
      '',
      'Everything else',
      'Unlimited',
    ],
  ]);
  // A host name shows what it stands for on hover.
  expect(host.querySelector('.monitor-host')?.getAttribute('title')).toBe(
    '198.51.100.20/32\nLooked up 1 minute ago',
  );
});

test('a line that needs a token carries a key, and shows what decides there', async () => {
  const { host } = await openPanel({ access: WITH_PARTS });

  expect(textsOf(host, '.monitor-rules th').slice(0, 3)).toStrictEqual([
    'Who',
    'Route',
    'Algorithm',
  ]);
  expect(placesOf(host)).toStrictEqual([
    ['carbon', 'nn', '·', true],
    ['Everything else', 'any', '·', false],
    ['proton', 'any', '·', false],
    ['carbon', 'nn', 'Unlimited', true],
    ['proton', 'any', 'Refused', false],
    ['Everything else', 'any', 'Unlimited', false],
  ]);
});

test('a line that refuses has no key, a token would not open it', async () => {
  const line = { part: null, limits: [] };
  const closed: AccessRuleView = {
    ...EVERYONE,
    routes: [
      { ...line, route: null, policy: 'allow', needsToken: true },
      { ...line, route: PROTON, policy: 'block', needsToken: null },
    ],
  };
  const { host } = await openPanel({
    access: { ...WITH_PARTS, rules: [closed] },
  });

  expect(placesOf(host)).toStrictEqual([
    ['proton', 'any', 'Refused', false],
    ['Everything else', 'any', 'Unlimited', true],
  ]);
});

test('the refusal message is kept, and a blank one goes back to the default', async () => {
  const { host, changed } = await openPanel();
  const message = host.querySelector<HTMLTextAreaElement>('#refusal-message');

  expect(message?.placeholder).toBe('Ask its operator.');

  typeInto(message, 'Write to https://example.org/contact');
  click(byText(host, 'button', 'Save the message'));
  await advance();
  typeInto(message, '  ');
  click(byText(host, 'button', 'Save the message'));
  await advance();

  expect(changed).toStrictEqual([
    {
      method: 'PUT',
      route: '/access/settings',
      body: { refusalMessage: 'Write to https://example.org/contact' },
    },
    {
      method: 'PUT',
      route: '/access/settings',
      body: { refusalMessage: null },
    },
  ]);
});

test('the refused addresses say why, how much and what they were served; a click charts one, and it can be given a rule', async () => {
  const { host, asked } = await openPanel();

  expect(textsOf(host, '[data-testid="monitor-refused-totals"]')).toStrictEqual(
    ['1,250 requests refused, from 2 addresses.'],
  );
  expect(textsOf(host, '.monitor-legend li')).toStrictEqual([
    'Over its limit 1,200',
    'Address refused 50',
  ]);
  expect(textsOf(host, '[data-testid="monitor-refused"] td')).toStrictEqual([
    '198.51.100.7',
    'Everyone',
    '1,200',
    'Over its limit',
    '1,000',
    '120',
    '2 hours ago',
    '1 minute ago',
    'Rule',
    '192.0.2.8',
    'Lab',
    '50',
    'Address refused 40, Over its limit 10',
    '50',
    '0',
    '2 hours ago',
    '2 hours ago',
    'Rule',
  ]);

  click(byText(host, '[data-testid="monitor-refused"] code', '198.51.100.7'));
  await advance();

  expect(asked.at(-1)).toBe(
    `${BASE_PATH}/requests/refused?from=${NOW - 7 * DAY}&to=${NOW}&address=198.51.100.7&limit=1`,
  );

  click(
    host.querySelector(
      '[data-testid="monitor-refused"] [aria-label="Add a rule for 198.51.100.7"]',
    ),
  );
  await advance();

  expect(
    document.querySelector<HTMLInputElement>('#rule-addresses')?.value,
  ).toBe('198.51.100.7');
});

test('a reader who may not change the rules sees them without the controls', async () => {
  const { host } = await openPanel({ canManage: false });

  expect(textsOf(host, '[data-testid="monitor-rule"]')).toHaveLength(3);

  for (const text of ['Add addresses', 'Create a token']) {
    expect(textsOf(host, 'button')).not.toContain(text);
  }

  expect(host.querySelector('[aria-label^="Add a rule for"]')).toBeNull();

  expect(host.querySelector('[aria-label="Change Everyone"]')).toBeNull();
  expect(
    textsOf(host, '[data-testid="monitor-refusal-message"]'),
  ).toStrictEqual(['Ask its operator.']);
});

/**
 * The lines of the rules: route, part, first cell of what it allows, and
 * whether a key says it needs a token.
 * @param host - the panel
 * @returns them, rule after rule
 */
function placesOf(host: HTMLElement) {
  const places: Array<[...string[], boolean]> = [];
  for (const row of host.querySelectorAll('[data-testid="monitor-rule"] tr')) {
    const cells = textsOf(row, 'td:not([rowspan])').slice(0, 3);
    places.push([...cells, row.querySelector('.monitor-rule__key') !== null]);
  }
  return places;
}
