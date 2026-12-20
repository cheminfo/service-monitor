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

test('a token is created for an address, with limits of its own on each route, and shown once', async () => {
  const { host, changed } = await openPanel();
  click(host.querySelector('[aria-label="Create a token for Everyone"]'));
  await advance();
  typeInto(document.querySelector('#rule-label'), 'Acme');
  typeInto(document.querySelector('#rule-addresses'), '203.0.113.9');
  pick(selectOf('What every route may be sent'), 'block');
  pick(selectOf('What carbon may be sent'), 'allow');
  typeInto(fieldOf('Requests of proton in 1 min'), '50');
  typeInto(fieldOf('Requests of proton in 30 days'), '5000');
  click(byText(document, 'button', 'Save'));
  await advance();

  expect(changed).toStrictEqual([
    {
      method: 'POST',
      route: '/access/rules',
      body: {
        kind: 'token',
        label: 'Acme',
        addresses: ['203.0.113.9'],
        routes: [
          { route: null, part: null, policy: 'block', limits: [] },
          { route: CARBON, part: null, policy: 'allow', limits: [] },
          {
            route: PROTON,
            part: null,
            policy: 'limit',
            limits: [
              { requests: 50, windowMs: MINUTE },
              { requests: 5000, windowMs: 30 * DAY },
            ],
          },
        ],
        limitScope: 'rule',
        note: '',
        expiresAt: null,
      },
    },
  ]);
  expect(textsOf(host, '.monitor-token')).toStrictEqual(['sat_secret']);

  click(byText(host, 'button', 'Done'));

  expect(textsOf(host, '.monitor-token')).toStrictEqual([]);
});

test('the rule of everyone is changed on one route, and offers neither a name nor a removal', async () => {
  const { host, changed } = await openPanel();

  expect(host.querySelector('[aria-label="Remove Everyone"]')).toBeNull();

  click(host.querySelector('[aria-label="Change Everyone"]'));
  await advance();

  expect(document.querySelector('#rule-label')).toBeNull();
  expect(
    textsOf(selectOf('What every route may be sent'), 'option'),
  ).toStrictEqual(['At most', 'Unlimited', 'Refused']);
  expect(fieldOf('Requests of proton in 5 min')?.placeholder).toBe('5');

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
            limits: [{ requests: 2, windowMs: 5 * MINUTE }],
          },
        ],
        limitScope: 'address',
        note: '',
        expiresAt: null,
      },
    },
  ]);
});

test('a limit that is not a number keeps the dialog open and sends nothing', async () => {
  const { host, changed } = await openPanel();
  click(byText(host, 'button', 'Add addresses'));
  await advance();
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

test('an algorithm has a row of its own, closed until the rule names it', async () => {
  const { host, changed } = await openPanel({ access: WITH_PARTS });
  click(host.querySelector('[aria-label="Change Lab"]'));
  await advance();

  expect(
    textsOf(document, '.monitor-limits thead th').slice(0, 3),
  ).toStrictEqual(['Route', 'Algorithm', 'May send']);

  expect([
    pickedOf('every route'),
    pickedOf('carbon'),
    pickedOf('carbon hose'),
    pickedOf('carbon nn'),
  ]).toStrictEqual([
    'Unlimited',
    'As every route',
    'As every route',
    'Needs a token',
  ]);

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
