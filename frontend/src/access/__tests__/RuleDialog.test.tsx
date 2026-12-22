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

import { CARBON, PROTON, WITH_PARTS } from './accessFixtures.ts';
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
  expect(
    textsOf(selectOf('What every route may be sent'), 'option'),
  ).toStrictEqual(['Refused', 'At most', 'Unlimited']);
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
          },
          {
            route: PROTON,
            part: null,
            policy: 'limit',
            limits: [
              { requests: 2, windowMs: 5 * MINUTE },
              { requests: 20, windowMs: DAY },
            ],
          },
        ],
        limitScope: 'address',
        note: '',
        expiresAt: null,
      },
    },
  ]);
});

test('a new rule refuses everything until a line allows it', async () => {
  const { host, changed } = await openPanel({ access: WITH_PARTS });
  click(byText(host, 'button', 'Add addresses'));
  await advance();

  expect([
    pickedOf('every route'),
    pickedOf('carbon'),
    pickedOf('carbon nn'),
    pickedOf('proton'),
  ]).toStrictEqual([
    'Refused',
    'As every route',
    'With a token, as every route',
    'As every route',
  ]);

  pick(selectOf('What carbon may be sent'), 'allow');
  typeInto(document.querySelector('#rule-label'), 'Course');
  typeInto(document.querySelector('#rule-addresses'), '198.51.100.7');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed[0]?.body).toMatchObject({
    routes: [
      { route: null, part: null, policy: 'block' },
      { route: CARBON, part: null, policy: 'allow' },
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

test('the limits are a tree, where a line follows the one it is under', async () => {
  const { host, changed } = await openPanel({ access: WITH_PARTS });
  click(host.querySelector('[aria-label="Change Lab"]'));
  await advance();

  expect(
    textsOf(document, '.monitor-limits thead th').slice(0, 3),
  ).toStrictEqual(['Route and algorithm', 'May send', 'Requests in']);
  expect(textsOf(document, '.monitor-limits tbody th')).toStrictEqual([
    'Every route',
    'carbon',
    'hose',
    'nn',
    'proton',
  ]);
  expect(textsOf(document, '.monitor-limits__words')).toStrictEqual([
    'unlimited',
    'unlimited',
    'unlimited',
  ]);

  expect([
    pickedOf('every route'),
    pickedOf('carbon'),
    pickedOf('carbon hose'),
    pickedOf('carbon nn'),
  ]).toStrictEqual([
    'Unlimited',
    'As every route',
    'As every route',
    'With a token, as every route',
  ]);

  expect(
    textsOf(selectOf('What carbon nn may be sent'), 'option'),
  ).toStrictEqual([
    'With a token, as every route',
    'With a token, at most',
    'With a token, unlimited',
    'Without a token, at most',
    'Without a token, unlimited',
  ]);

  pick(selectOf('What carbon may be sent'), 'block');

  expect(pickedOf('carbon hose')).toBe('As carbon');
  expect(textsOf(document, '.monitor-limits__words')).toStrictEqual([
    'refused',
    'refused',
  ]);

  pick(selectOf('What carbon may be sent'), 'none');
  pick(selectOf('What carbon nn may be sent'), 'token-limit');
  typeInto(fieldOf('Requests of carbon nn in 1 min'), '10');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed[0]?.body).toMatchObject({
    routes: [
      { route: null, part: null, policy: 'allow' },
      {
        route: CARBON,
        part: 'nn',
        policy: 'limit',
        limits: [{ requests: 10, windowMs: MINUTE }],
        tokenOnly: true,
      },
      { route: PROTON, part: null, policy: 'block' },
    ],
  });
});

/**
 * What the select of a row says.
 * @param name - the row's name
 * @returns the words picked
 */
function pickedOf(name: string) {
  return selectOf(`What ${name} may be sent`).selectedOptions[0]?.textContent;
}
