import { expect, test } from 'vitest';

import type { RouteRule } from '../../types.ts';
import { linesOf, opensToToken, tokensOf } from '../ruleLines.ts';

import {
  CARBON,
  EVERYONE,
  LAB,
  NIGHTLY,
  PROTON,
  WITH_PARTS,
} from './accessFixtures.ts';

const UNLIMITED: Pick<RouteRule, 'policy' | 'limits'> = {
  policy: 'allow',
  limits: [],
};
const REFUSED: Pick<RouteRule, 'policy' | 'limits'> = {
  policy: 'block',
  limits: [],
};
const NN = { route: CARBON, part: 'nn' };

test('the lines of a rule go from a part to its route, then to everything else', () => {
  const lines = linesOf(
    {
      kind: 'addresses',
      routes: [
        { route: null, part: null, ...UNLIMITED, limits: [] },
        { route: CARBON, part: null, ...UNLIMITED, limits: [] },
        { route: CARBON, part: 'hose', ...REFUSED, limits: [] },
        { route: PROTON, part: null, ...REFUSED, limits: [] },
      ],
    },
    WITH_PARTS.routes,
  );

  expect(
    lines.map(({ route, part, said, needsToken }) => [
      route,
      part,
      said?.policy,
      needsToken,
    ]),
  ).toStrictEqual([
    [CARBON, 'hose', 'block', false],
    [CARBON, 'nn', undefined, true],
    [CARBON, null, 'allow', false],
    [PROTON, null, 'block', false],
    [null, null, 'allow', false],
  ]);
});

test('a line for token holders only shows what it allows them', () => {
  const held = {
    ...NN,
    policy: 'limit' as const,
    tokenOnly: true,
    limits: [{ requests: 10, windowMs: 60_000 }],
  };
  const routes: RouteRule[] = [{ route: null, part: null, ...REFUSED }, held];

  expect(
    linesOf({ kind: 'addresses', routes }, WITH_PARTS.routes)[0],
  ).toStrictEqual({ ...NN, said: held, needsToken: true });
  expect(opensToToken({ routes }, NN)).toBe(true);
});

test('the line that refuses every other route shows only when there is one', () => {
  expect(routesOf(CARBON, PROTON)).toStrictEqual([CARBON, PROTON]);
  expect(routesOf(CARBON)).toStrictEqual([CARBON, null]);
  expect(routesOf()).toStrictEqual([null]);
});

test('a token opens a part a rule refuses by name, and not one it allows', () => {
  const needing = (kind: 'everyone' | 'addresses', policy: typeof UNLIMITED) =>
    linesOf(
      { kind, routes: [{ ...NN, ...policy, limits: [] }] },
      WITH_PARTS.routes,
    )[0]?.needsToken;

  expect(needing('everyone', REFUSED)).toBe(true);
  expect(needing('everyone', UNLIMITED)).toBe(false);
  expect(needing('addresses', REFUSED)).toBe(true);
});

test('the tokens of a line are those made for it, from its rule', () => {
  const rules = [
    made(5, LAB.id, 'nn'),
    made(6, EVERYONE.id, 'nn'),
    made(7, LAB.id, 'hose'),
    made(8, LAB.id, 'nn'),
    LAB,
    EVERYONE,
  ];

  expect(idsOf(tokensOf(LAB, NN, rules))).toStrictEqual([5, 8]);
  expect(idsOf(tokensOf(EVERYONE, NN, rules))).toStrictEqual([6]);
  expect(
    idsOf(tokensOf(EVERYONE, { route: PROTON, part: 'nn' }, rules)),
  ).toStrictEqual([]);
});

test('a token is offered where its rule allows something there', () => {
  const every = { route: null, part: null };
  const route = { route: CARBON, part: null };
  const opens = (routes: RouteRule[]) => opensToToken({ routes }, NN);

  expect(opens([{ ...every, ...UNLIMITED }])).toBe(true);
  expect(opens([{ ...every, ...REFUSED }])).toBe(false);
  expect(
    opens([
      { ...every, ...REFUSED },
      { ...route, ...UNLIMITED },
    ]),
  ).toBe(true);
  // A line refusing the part only says that it needs a token.
  expect(
    opens([
      { ...every, ...UNLIMITED },
      { ...NN, ...REFUSED },
    ]),
  ).toBe(true);
  expect(
    opens([
      { ...route, ...REFUSED },
      { ...NN, ...REFUSED },
    ]),
  ).toBe(false);
  expect(
    opens([
      { ...every, ...REFUSED },
      { ...NN, ...UNLIMITED },
    ]),
  ).toBe(true);
  expect(opens([{ route: PROTON, part: null, ...UNLIMITED }])).toBe(false);
});

function made(id: number, parentId: number, part: string) {
  return {
    ...NIGHTLY,
    id,
    parentId,
    routes: [{ route: CARBON, part, ...UNLIMITED }],
  };
}

function idsOf(tokens: ReadonlyArray<{ id: number }>) {
  const ids: number[] = [];
  for (const { id } of tokens) ids.push(id);
  return ids;
}

/**
 * The routes a rule shows a line for, when it allows some and refuses the
 * others.
 * @param named - the routes it allows
 * @returns the routes of its lines, null for every other one
 */
function routesOf(...named: string[]): Array<string | null> {
  const routes: RouteRule[] = [{ route: null, part: null, ...REFUSED }];
  for (const route of named) routes.push({ route, part: null, ...UNLIMITED });
  const shown: Array<string | null> = [];
  for (const line of linesOf(
    { kind: 'addresses', routes },
    WITH_PARTS.routes,
  )) {
    if (line.part === null) shown.push(line.route);
  }
  return shown;
}
