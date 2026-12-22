import { expect, test } from 'vitest';

import type { RouteRule } from '../../types.ts';
import { linesOf, needsAnyToken, tokensOf } from '../ruleLines.ts';

import {
  CARBON,
  EVERYONE,
  LAB,
  NIGHTLY,
  PROTON,
  WITH_PARTS,
} from './accessFixtures.ts';

type Said = Pick<RouteRule, 'policy' | 'limits' | 'needsToken'>;

const UNLIMITED: Said = { policy: 'allow', limits: [], needsToken: null };
const REFUSED: Said = { policy: 'block', limits: [], needsToken: null };
const TOKEN: Said = { policy: null, limits: [], needsToken: true };
const EVERY = { route: null, part: null };
const NN = { route: CARBON, part: 'nn' };

test('the lines of a rule go from a part to its route, then to everything else', () => {
  const lines = linesOf(
    {
      routes: [
        { ...EVERY, ...UNLIMITED, needsToken: false },
        { route: CARBON, part: null, ...UNLIMITED },
        { route: CARBON, part: 'hose', ...REFUSED },
        { ...NN, ...TOKEN },
        { route: PROTON, part: null, ...REFUSED },
      ],
    },
    WITH_PARTS.routes,
  );

  // The line of "nn" only says it needs a token: its route decides.
  expect(
    lines.map(({ route, part, said, needsToken }) => [
      route,
      part,
      said.route,
      said.policy,
      needsToken,
    ]),
  ).toStrictEqual([
    [CARBON, 'hose', CARBON, 'block', false],
    [CARBON, 'nn', CARBON, 'allow', true],
    [CARBON, null, CARBON, 'allow', false],
    [PROTON, null, PROTON, 'block', false],
    [null, null, null, 'allow', false],
  ]);
});

test('a line that needs a token shows what it allows', () => {
  const held: RouteRule = {
    ...NN,
    policy: 'limit',
    limits: [{ requests: 10, windowMs: 60_000 }],
    needsToken: true,
  };
  const routes: RouteRule[] = [{ ...EVERY, ...REFUSED }, held];

  expect(linesOf({ routes }, WITH_PARTS.routes)[0]).toStrictEqual({
    ...NN,
    said: held,
    needsToken: true,
  });
});

test('the line that refuses every other route shows only when there is one', () => {
  expect(routesOf(false, CARBON, PROTON)).toStrictEqual([CARBON, PROTON]);
  expect(routesOf(false, CARBON)).toStrictEqual([CARBON, null]);
  expect(routesOf(false)).toStrictEqual([null]);
  // Or when it says that a token is needed.
  expect(routesOf(true, CARBON, PROTON)).toStrictEqual([CARBON, PROTON, null]);
});

test('the tokens of a rule are those made from it', () => {
  const rules = [
    made(5, LAB.id),
    made(6, EVERYONE.id),
    made(7, LAB.id),
    LAB,
    EVERYONE,
  ];

  expect(idsOf(tokensOf(LAB, rules))).toStrictEqual([5, 7]);
  expect(idsOf(tokensOf(EVERYONE, rules))).toStrictEqual([6]);
  expect(idsOf(tokensOf({ id: 99 }, rules))).toStrictEqual([]);
});

test('a rule offers tokens when a line of it needs one', () => {
  const every: RouteRule = { ...EVERY, ...UNLIMITED, needsToken: false };
  const refused: RouteRule = { ...every, policy: 'block' };

  expect(needsAnyToken({ routes: [every] })).toBe(false);
  expect(needsAnyToken({ routes: [every, { ...NN, ...TOKEN }] })).toBe(true);
  expect(needsAnyToken({ routes: [{ ...every, needsToken: true }] })).toBe(
    true,
  );
  // A token would not open a line that refuses.
  expect(needsAnyToken({ routes: [refused, { ...NN, ...TOKEN }] })).toBe(false);
  // A part that says nothing follows its route.
  expect(
    needsAnyToken({
      routes: [
        refused,
        { route: CARBON, part: null, ...UNLIMITED, needsToken: true },
        { ...NN, ...UNLIMITED },
      ],
    }),
  ).toBe(true);
});

function made(id: number, parentId: number) {
  return { ...NIGHTLY, id, parentId };
}

function idsOf(tokens: ReadonlyArray<{ id: number }>) {
  const ids: number[] = [];
  for (const { id } of tokens) ids.push(id);
  return ids;
}

/**
 * The routes a rule shows a line for, when it allows some and refuses the
 * others.
 * @param needsToken - whether the line of every other route needs a token
 * @param named - the routes it allows
 * @returns the routes of its lines, null for every other one
 */
function routesOf(
  needsToken: boolean,
  ...named: string[]
): Array<string | null> {
  const routes: RouteRule[] = [{ ...EVERY, ...REFUSED, needsToken }];
  for (const route of named) routes.push({ route, part: null, ...UNLIMITED });
  const shown: Array<string | null> = [];
  for (const line of linesOf({ routes }, WITH_PARTS.routes)) {
    if (line.part === null) shown.push(line.route);
  }
  return shown;
}
