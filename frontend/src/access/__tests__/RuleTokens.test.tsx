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
import { NOW } from '../../__tests__/fixtures.ts';

import {
  ACCESS,
  CARBON,
  EVERYONE,
  LAB,
  WITH_TOKENS,
} from './accessFixtures.ts';
import { openPanel } from './openPanel.tsx';

const DAY = 24 * 3_600_000;
const EVERYONE_LINE = { route: null, part: null };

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

test('the tokens of a line are listed under their rule, and changed there', async () => {
  const { host, asked, changed } = await openPanel({ access: WITH_TOKENS });

  expect(textsOf(host, '[data-testid="monitor-rule"]')).toHaveLength(3);
  expect(textsOf(host, '[data-testid="monitor-rule-tokens"]')).toStrictEqual([
    ' carbon nn: 1 token',
    ' carbon nn: 1 token',
  ]);

  const [, ofLab] = host.querySelectorAll(
    '[data-testid="monitor-rule-tokens"]',
  );
  click(ofLab);
  await advance();

  expect(textsOf(document, '.monitor-tokens td')).toStrictEqual([
    'Nightly',
    '…abcdCopy',
    'never',
    '7',
    '1 hour ago',
    '',
  ]);

  click(document.querySelector('[aria-label="Disable the token Nightly"]'));
  await advance();
  click(byText(document, '.monitor-tokens button', 'Nightly'));
  await advance();

  expect(changed).toStrictEqual([
    { method: 'PATCH', route: '/access/rules/5', body: { disabled: true } },
  ]);
  expect(asked.some((url) => url.includes('ruleId=5'))).toBe(true);
  expect(
    textsOf(host, '[data-testid="monitor-rule-requests"] h4'),
  ).toStrictEqual(['The token Nightly, by the day']);
});

test('a token is copied again from the list, and shown when the clipboard refuses it', async () => {
  const { host, asked } = await openPanel({ access: WITH_TOKENS });
  const [ofEveryone, ofLab] = host.querySelectorAll(
    '[data-testid="monitor-rule-tokens"]',
  );
  click(ofLab);
  await advance();
  const copyNightly = () =>
    document.querySelector('[aria-label="Copy the token Nightly"]');

  expect(asked.some((url) => url.endsWith('/token'))).toBe(false);

  const written: string[] = [];
  vi.stubGlobal(
    'ClipboardItem',
    class {
      readonly items: Record<string, Promise<Blob>>;
      constructor(items: Record<string, Promise<Blob>>) {
        this.items = items;
      }
    },
  );
  const write = async ([item]: Array<{
    items: Record<string, Promise<Blob>>;
  }>) => {
    const blob = await item?.items['text/plain'];
    written.push((await blob?.text()) ?? '');
  };
  vi.stubGlobal('navigator', { clipboard: { write } });
  click(copyNightly());
  await advance();

  expect(asked.at(-1)).toMatch(/\/access\/rules\/5\/token$/);
  expect(written).toStrictEqual(['sat_whole']);
  expect(copyNightly()?.textContent).toBe('Copied');
  expect(document.querySelector('.monitor-tokens .monitor-token')).toBeNull();

  vi.stubGlobal('navigator', {});
  click(copyNightly());
  await advance();

  expect(
    document.querySelector('.monitor-tokens .monitor-token')?.textContent,
  ).toBe('sat_whole');

  // Created before tokens were kept.
  click(ofEveryone);
  await advance();

  expect(
    document.querySelector<HTMLButtonElement>(
      '[aria-label="Copy the token Course"]',
    )?.disabled,
  ).toBe(true);
});

test('a token is created for a line with a name and an end, then shown', async () => {
  const { host, changed } = await openPanel({ access: WITH_TOKENS });

  click(
    host.querySelector('[aria-label="Create a token for carbon nn, from Lab"]'),
  );
  await advance();

  expect(textsOf(document, '.bp6-dialog-header')).toStrictEqual([
    'A token for carbon nn',
  ]);

  typeInto(document.querySelector('#token-label'), 'Course');
  click(byText(document, '.monitor-radios label', 'In a week'));
  click(byText(document, 'button', 'Create'));
  await advance();

  expect(changed).toStrictEqual([
    {
      method: 'POST',
      route: '/access/rules/3/tokens',
      body: {
        route: CARBON,
        part: 'nn',
        label: 'Course',
        expiresAt: NOW + 7 * DAY,
      },
    },
  ]);
  expect(
    document.querySelector('[data-testid="monitor-created-token"] code')
      ?.textContent,
  ).toBe('sat_secret');

  click(byText(document, 'button', 'Done'));
  await advance();

  expect(
    document.querySelector('[data-testid="monitor-created-token"]'),
  ).toBeNull();
});

test('a token is offered only where its rule allows something', async () => {
  const creators = async (access: typeof WITH_TOKENS) => {
    const { host } = await openPanel({ access });
    const names: Array<string | null> = [];
    for (const button of host.querySelectorAll('button')) {
      if (!button.textContent.includes('Create a token')) continue;
      names.push(button.getAttribute('aria-label'));
    }
    return names;
  };
  const closed = {
    ...EVERYONE,
    routes: [{ ...EVERYONE_LINE, policy: 'block' as const, limits: [] }],
  };

  await expect(creators(WITH_TOKENS)).resolves.toStrictEqual([
    'Create a token for carbon nn, from Everyone',
    'Create a token for carbon nn, from Lab',
  ]);
  await expect(
    creators({ ...WITH_TOKENS, rules: [LAB, closed] }),
  ).resolves.toStrictEqual(['Create a token for carbon nn, from Lab']);
});

test('a disabled rule is greyed, and its switch enables it', async () => {
  const { host, changed } = await openPanel({
    access: { ...ACCESS, rules: [{ ...LAB, disabled: true }, EVERYONE] },
  });
  const [, lab] = host.querySelectorAll('[data-testid="monitor-rule"]');

  expect(lab?.className).toBe('monitor-rule--disabled');
  expect(lab?.querySelector('.monitor-rule__who')?.textContent).toContain(
    'Disabled',
  );
  expect(host.querySelector('[aria-label="Disable Everyone"]')).toBeNull();

  click(host.querySelector('[aria-label="Enable Lab"]'));
  await advance();

  expect(changed).toStrictEqual([
    { method: 'PATCH', route: '/access/rules/3', body: { disabled: false } },
  ]);
});

test('a reader who may not change the rules sees the tokens of a line, not the buttons', async () => {
  const { host } = await openPanel({ access: WITH_TOKENS, canManage: false });

  expect(textsOf(host, '[data-testid="monitor-rule-tokens"]')).toHaveLength(2);
  expect(host.querySelector('[aria-label^="Create a token for"]')).toBeNull();
  expect(host.querySelector('.monitor-switch')).toBeNull();

  const [, ofLab] = host.querySelectorAll(
    '[data-testid="monitor-rule-tokens"]',
  );
  click(ofLab);
  await advance();

  expect(textsOf(document, '.monitor-tokens td')[1]).toBe('…abcd');
});
