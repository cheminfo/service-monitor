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

import { ACCESS, CARBON, WITH_PARTS, WITH_TOKENS } from './accessFixtures.ts';
import { fieldOf, openPanel } from './openPanel.tsx';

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
      'Acme #4 …wxyz only from203.0.113.9/32Counted all togetherEnds tomorrow',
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
      'Lab #3192.0.2.0/24lab.example.org = 198.51.100.20/32Create a token',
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
    [
      'Everyone #1Whoever no other rule names AcmeCreate a token',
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
  ]);
});

test('a rule that covers a route says which algorithm it leaves closed', async () => {
  const { host } = await openPanel({ access: WITH_PARTS });
  const places: string[][] = [];
  for (const row of host.querySelectorAll('[data-testid="monitor-rule"] tr')) {
    const cells = textsOf(row, 'td:not([rowspan])');
    places.push(cells.slice(0, 3));
  }

  expect(textsOf(host, '.monitor-rules th').slice(0, 3)).toStrictEqual([
    'Who',
    'Route',
    'Algorithm',
  ]);
  expect(places).toStrictEqual([
    ['proton', 'any', '·'],
    ['carbon', 'nn', 'Needs a tokenCreate a token'],
    ['proton', 'any', 'Refused'],
    ['Everything else', 'any', 'Unlimited'],
    ['carbon', 'nn', 'Needs a tokenCreate a token'],
    ['Everything else', 'any', '·'],
  ]);
});

test('a line that needs a token shows the ones that open it, and creates another', async () => {
  const { host, asked, changed } = await openPanel({ access: WITH_TOKENS });

  expect(
    [...host.querySelectorAll('[data-testid="monitor-line-token"]')].map(
      (token) => [
        token.closest('tbody')?.querySelector('.monitor-rule__name')
          ?.textContent,
        token.textContent.trim(),
        token.getAttribute('title'),
      ],
    ),
  ).toStrictEqual([
    ['Lab', 'Nightly', '…abcd from any address'],
    ['Everyone', 'Nightly', '…abcd from any address'],
  ]);

  click(host.querySelector('[data-testid="monitor-line-token"]'));
  await advance();

  expect(asked.some((url) => url.includes('ruleId=5'))).toBe(true);

  click(
    host.querySelector('[aria-label="Create a token for carbon nn, from Lab"]'),
  );
  await advance();

  expect(
    document.querySelector<HTMLTextAreaElement>('#rule-addresses')?.value,
  ).toBe('192.0.2.0/24\nlab.example.org');

  typeInto(document.querySelector('#rule-label'), 'Course');
  typeInto(fieldOf('Requests of carbon nn in 24 h'), '100');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed).toStrictEqual([
    {
      method: 'POST',
      route: '/access/rules',
      body: {
        kind: 'token',
        label: 'Course',
        addresses: ['192.0.2.0/24', 'lab.example.org'],
        routes: [
          {
            route: CARBON,
            part: 'nn',
            policy: 'limit',
            limits: [{ requests: 100, windowMs: DAY }],
          },
        ],
        limitScope: 'rule',
        note: '',
        expiresAt: null,
      },
    },
  ]);
});

test('a token starts from whose it is, never from nothing', async () => {
  const creators = async (access: typeof WITH_TOKENS) => {
    const { host } = await openPanel({ access });
    const names: Array<string | null> = [];
    for (const button of host.querySelectorAll('button')) {
      if (!button.textContent.includes('Create a token')) continue;
      names.push(button.getAttribute('aria-label'));
    }
    return names;
  };

  await expect(creators(WITH_TOKENS)).resolves.toStrictEqual([
    'Create a token for carbon nn, from Lab',
    'Create a token for carbon nn, from Everyone',
  ]);
  await expect(
    creators({ ...WITH_TOKENS, routes: ACCESS.routes }),
  ).resolves.toStrictEqual([
    'Create a token for Lab',
    'Create a token for Everyone',
  ]);
});

test('a rule without a line that needs a token shows its tokens under its name', async () => {
  const { host } = await openPanel({
    access: { ...WITH_TOKENS, routes: ACCESS.routes },
  });

  expect(
    textsOf(host, '.monitor-rule__who [data-testid="monitor-line-token"]'),
  ).toStrictEqual([' Nightly', ' Acme', ' Nightly']);

  click(host.querySelector('[aria-label="Create a token for Lab"]'));
  await advance();

  expect(
    document.querySelector<HTMLTextAreaElement>('#rule-addresses')?.value,
  ).toBe('192.0.2.0/24\nlab.example.org');
});

test('a reader who may not change the rules sees the tokens of a line, not the button', async () => {
  const { host } = await openPanel({ access: WITH_TOKENS, canManage: false });

  expect(textsOf(host, '[data-testid="monitor-line-token"]')).toHaveLength(2);
  expect(host.querySelector('[aria-label^="Create a token for"]')).toBeNull();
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
    document.querySelector<HTMLTextAreaElement>('#rule-addresses')?.value,
  ).toBe('198.51.100.7');
});

test('a reader who may not change the rules sees them without the controls', async () => {
  const { host } = await openPanel({ canManage: false });

  expect(textsOf(host, '[data-testid="monitor-rule"]')).toHaveLength(3);

  for (const text of ['Add addresses', 'Create a token', 'Rule']) {
    expect(textsOf(host, 'button')).not.toContain(text);
  }

  expect(host.querySelector('[aria-label="Change Everyone"]')).toBeNull();
  expect(
    textsOf(host, '[data-testid="monitor-refusal-message"]'),
  ).toStrictEqual(['Ask its operator.']);
});
