// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  pick,
  textsOf,
  typeInto,
  unmountAll,
} from '../../__tests__/dom.ts';
import { NOW } from '../../__tests__/fixtures.ts';

import { CARBON, PROTON, WITH_PARTS, WITH_TOKENS } from './accessFixtures.ts';
import { fieldOf, openPanel, selectOf } from './openPanel.tsx';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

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

test('the rule of everyone is changed on one route, and offers neither a name nor a removal', async () => {
  const { host, changed } = await openPanel();

  expect(host.querySelector('[aria-label="Remove Everyone"]')).toBeNull();

  click(host.querySelector('[aria-label="Change Everyone"]'));
  await advance();

  expect(document.querySelector('#rule-label')).toBeNull();
  expect(textsOf(document, '.monitor-limits tbody th')).toStrictEqual([
    'Every route',
  ]);
  expect(
    textsOf(selectOf('What every route may be sent'), 'option'),
  ).toStrictEqual(['Refused', 'At most', 'Unlimited']);
  expect(
    document.querySelector('[aria-label="Remove the line of every route"]'),
  ).toBeNull();

  await addLine('proton');

  expect(fieldOf('Requests of proton in 5 min')).toBeNull();

  pick(selectOf('What proton may be sent'), 'limit');

  expect([
    fieldOf('Requests of proton in 5 min')?.value,
    fieldOf('Requests of proton in 24 h')?.value,
  ]).toStrictEqual(['5', '20']);

  typeInto(fieldOf('Requests of proton in 5 min'), '2');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed).toStrictEqual([
    {
      method: 'PUT',
      route: '/access/rules/1',
      body: {
        kind: 'everyone',
        label: 'Everyone',
        addresses: [],
        routes: [
          {
            route: null,
            part: null,
            policy: 'limit',
            limits: [
              { requests: 5, windowMs: 5 * MINUTE },
              { requests: 20, windowMs: DAY },
            ],
            needsToken: false,
          },
          {
            route: PROTON,
            part: null,
            policy: 'limit',
            limits: [
              { requests: 2, windowMs: 5 * MINUTE },
              { requests: 20, windowMs: DAY },
            ],
            needsToken: null,
          },
        ],
        limitScope: 'address',
        note: '',
        expiresAt: null,
      },
    },
  ]);
});

test('a new rule has one line; a line is added for a route or an algorithm on request', async () => {
  const { host, changed } = await openPanel({ access: WITH_PARTS });
  click(byText(host, 'button', 'Add addresses'));
  await advance();

  expect(textsOf(document, '.monitor-limits tbody th')).toStrictEqual([
    'Every route',
  ]);
  expect(pickedOf('every route')).toBe('Refused');
  expect(tokensTicked()).toStrictEqual([false]);
  expect(textsOf(document, '.bp6-dialog .monitor-note')).toStrictEqual([
    'Save the rule first, then create its tokens.',
  ]);

  click(byText(document, '.bp6-dialog button', 'Add a line'));
  await advance();

  expect(textsOf(document, '.bp6-menu > li')).toStrictEqual([
    'carbon',
    'Any algorithm',
    'hose',
    'nn',
    'proton',
  ]);

  click(document.querySelector('.bp6-menu [aria-label="carbon"]'));
  await advance();
  pick(selectOf('What carbon may be sent'), 'allow');
  await addLine('carbon nn');
  click(tokenBox('carbon nn'));
  typeInto(document.querySelector('#rule-label'), 'Course');
  typeInto(document.querySelector('#rule-addresses'), '198.51.100.7');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed[0]?.body).toMatchObject({
    routes: [
      { route: null, part: null, policy: 'block', needsToken: false },
      { route: CARBON, part: null, policy: 'allow', needsToken: null },
      { route: CARBON, part: 'nn', policy: null, needsToken: true },
    ],
  });
});

test('a limit that is not a number keeps the dialog open and sends nothing', async () => {
  const { host, changed } = await openPanel();
  click(byText(host, 'button', 'Add addresses'));
  await advance();
  pick(selectOf('What every route may be sent'), 'limit');
  typeInto(fieldOf('Requests of every route in 1 h'), 'many');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed).toStrictEqual([]);
  expect(document.querySelector('.bp6-dialog .bp6-callout')?.textContent).toBe(
    'The rule was not kept"many" in 1 h is not a number of requests.',
  );
});

test('a rule is removed only once confirmed, and a refusal is said', async () => {
  const { host, changed } = await openPanel({ removal: 'It is locked.' });
  click(host.querySelector('[aria-label="Remove Acme"]'));
  await advance();

  expect(changed).toStrictEqual([]);

  click(byText(document, '.bp6-alert button', 'Remove'));
  await advance();

  expect(changed).toStrictEqual([
    { method: 'DELETE', route: '/access/rules/4', body: null },
  ]);
  expect(document.querySelector('.bp6-alert')?.textContent).toContain(
    'It is locked.',
  );
});

test('a rule shows its own lines as a tree, where a line follows the one it is under', async () => {
  const { host, changed } = await openPanel({ access: WITH_PARTS });
  click(host.querySelector('[aria-label="Change Lab"]'));
  await advance();

  expect(
    textsOf(document, '.monitor-limits thead th').slice(0, 4),
  ).toStrictEqual(['Route and algorithm', 'Token', 'May send', 'Requests in']);
  // "nn" has a line, its route none: it stands alone, named with its route.
  expect(textsOf(document, '.monitor-limits tbody th')).toStrictEqual([
    'Every route',
    'carbon nn',
    'proton',
  ]);
  expect([
    pickedOf('every route'),
    pickedOf('carbon nn'),
    pickedOf('proton'),
  ]).toStrictEqual(['Unlimited', 'As every route', 'Refused']);
  expect(
    textsOf(selectOf('What carbon nn may be sent'), 'option'),
  ).toStrictEqual(['As every route', 'Refused', 'At most', 'Unlimited']);
  expect(textsOf(document, '.monitor-limits__words')).toStrictEqual([
    'unlimited',
  ]);
  expect(tokensTicked()).toStrictEqual([false, true, false]);
  expect(document.querySelectorAll('.monitor-limits__inherited')).toHaveLength(
    1,
  );

  await addLine('carbon');

  expect(textsOf(document, '.monitor-limits tbody th')).toStrictEqual([
    'Every route',
    'carbon',
    'nn',
    'proton',
  ]);

  pick(selectOf('What carbon may be sent'), 'block');

  expect(pickedOf('carbon nn')).toBe('As carbon');
  expect(textsOf(document, '.monitor-limits__words')).toStrictEqual([
    'refused',
  ]);

  pick(selectOf('What carbon may be sent'), 'none');
  pick(selectOf('What carbon nn may be sent'), 'limit');
  typeInto(fieldOf('Requests of carbon nn in 1 min'), '10');
  click(tokenBox('carbon'));

  expect(tokensTicked()).toStrictEqual([false, true, true, false]);

  click(byText(document, '.bp6-dialog button', 'Add a line'));
  await advance();

  expect(
    document
      .querySelector('.bp6-menu [aria-label="carbon nn"]')
      ?.getAttribute('aria-disabled'),
  ).toBe('true');

  click(document.querySelector('.bp6-menu [aria-label="carbon hose"]'));
  await advance();
  click(
    document.querySelector('[aria-label="Remove the line of carbon hose"]'),
  );

  expect(textsOf(document, '.monitor-limits tbody th')).toStrictEqual([
    'Every route',
    'carbon',
    'nn',
    'proton',
  ]);

  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed[0]?.body).toMatchObject({
    routes: [
      { route: null, part: null, policy: 'allow', needsToken: false },
      { route: PROTON, part: null, policy: 'block', needsToken: null },
      {
        route: CARBON,
        part: 'nn',
        policy: 'limit',
        limits: [{ requests: 10, windowMs: MINUTE }],
        needsToken: true,
      },
      { route: CARBON, part: null, policy: null, needsToken: true },
    ],
  });
});

test('the dialog of a rule lists its tokens, and creates one', async () => {
  const { host, changed } = await openPanel({ access: WITH_TOKENS });
  click(host.querySelector('[aria-label="Change Lab"]'));
  await advance();

  expect(
    textsOf(document, '.monitor-dialog-tokens td').slice(0, 3),
  ).toStrictEqual(['Nightly', '…abcdCopy', 'never']);

  click(document.querySelector('[aria-label="Create a token for Lab"]'));
  await advance();

  expect(textsOf(document, '.bp6-dialog-header')).toStrictEqual([
    'Change Lab',
    'A token for Lab',
  ]);

  typeInto(document.querySelector('#token-label'), 'Thesis');
  click(byText(document, 'button', 'Create'));
  await advance();

  expect(changed).toStrictEqual([
    {
      method: 'POST',
      route: '/access/rules/3/tokens',
      body: { label: 'Thesis', expiresAt: null },
    },
  ]);
});

/**
 * Add a line to the rule of the dialog, from the menu of routes.
 * @param name - the line's name, as the menu labels it
 */
async function addLine(name: string) {
  click(byText(document, '.bp6-dialog button', 'Add a line'));
  await advance();
  click(document.querySelector(`.bp6-menu [aria-label="${CSS.escape(name)}"]`));
  await advance();
}

/**
 * The box that says whether a row needs a token.
 * @param name - the row's name
 * @returns it
 */
function tokenBox(name: string) {
  return fieldOf(`${name} needs a token`);
}

/**
 * Whether each row needs a token, as its box shows it.
 * @returns them, in the order of the rows
 */
function tokensTicked() {
  const ticked: boolean[] = [];
  for (const box of document.querySelectorAll<HTMLInputElement>(
    '.monitor-limits__token input',
  )) {
    ticked.push(box.checked);
  }
  return ticked;
}

/**
 * What the select of a row says.
 * @param name - the row's name
 * @returns the words picked
 */
function pickedOf(name: string) {
  return selectOf(`What ${name} may be sent`).selectedOptions[0]?.textContent;
}
