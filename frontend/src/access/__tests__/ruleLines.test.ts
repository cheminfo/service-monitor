import { expect, test } from 'vitest';

import { linesOf, tokensOpening } from '../ruleLines.ts';

import {
  CARBON,
  EVERYONE,
  LAB,
  PROTON,
  TOKEN,
  WITH_PARTS,
} from './accessFixtures.ts';

const UNLIMITED = { policy: 'allow', limits: [] } as const;
const REFUSED = { policy: 'block', limits: [] } as const;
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

test('a token opens a part a rule refuses by name, and not one it allows', () => {
  const needing = (
    kind: 'everyone' | 'token',
    policy: typeof UNLIMITED | typeof REFUSED,
  ) =>
    linesOf(
      { kind, routes: [{ ...NN, ...policy, limits: [] }] },
      WITH_PARTS.routes,
    )[0]?.needsToken;

  expect(needing('everyone', REFUSED)).toBe(true);
  expect(needing('everyone', UNLIMITED)).toBe(false);
  expect(needing('token', REFUSED)).toBe(false);
});

test('the tokens of a line are those usable there that allow it', () => {
  const every = { route: null, part: null };
  const rules = [
    token(4, [{ ...every, ...UNLIMITED, limits: [] }]),
    token(5, [
      { ...every, ...UNLIMITED, limits: [] },
      { ...NN, ...REFUSED, limits: [] },
    ]),
    token(6, [{ route: PROTON, part: null, ...UNLIMITED, limits: [] }]),
    token(7, [{ ...NN, ...UNLIMITED, limits: [] }]),
    LAB,
    EVERYONE,
  ];
  const opening = (tokenIds: number[]) =>
    tokensOpening({ tokenIds }, NN, rules).map(({ id }) => id);

  expect(opening([4, 5, 6, 7])).toStrictEqual([4, 7]);
  expect(opening([5, 7])).toStrictEqual([7]);
  expect(opening([])).toStrictEqual([]);
  expect(
    tokensOpening({ tokenIds: [5, 6] }, undefined, rules).map(({ id }) => id),
  ).toStrictEqual([5, 6]);
});

function token(id: number, routes: typeof TOKEN.routes) {
  return { ...TOKEN, id, routes };
}
