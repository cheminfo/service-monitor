import { expect, test } from 'vitest';

import {
  addRow,
  changeRoute,
  followedRow,
  needsTokenOf,
  removeRow,
} from '../rowChange.ts';
import type { RuleDraft } from '../ruleDraft.ts';
import { draftOfRule, ruleOfDraft } from '../ruleDraft.ts';

const HOUR = 3_600_000;
const NOW = 1_790_000_000_000;
const CARBON = { route: '/v1/predict/carbon', part: null };
const PROTON = { route: '/v1/predict/proton', part: null };
const ROUTES = [CARBON, PROTON];
const EVERY = { route: null, part: null };

test('a part follows its route, then every route', () => {
  const hose = { route: CARBON.route, part: 'hose' };
  const nn = { route: CARBON.route, part: 'nn' };
  const guarded = [CARBON, hose, nn, PROTON];
  const followedBy = (change?: { policy: 'allow' | 'none' }) => {
    let draft = withRows(
      draftOfRule({ kind: 'addresses', addresses: [] }),
      guarded,
    );
    if (change) draft = changeRoute(draft, CARBON, change);
    const followed: Array<string | null | undefined> = [];
    for (const row of draft.routes) {
      followed.push(followedRow(draft, row)?.route);
    }
    return followed;
  };

  expect(followedBy()).toStrictEqual([undefined, null, null, null, null]);
  expect(followedBy({ policy: 'allow' })).toStrictEqual([
    undefined,
    null,
    CARBON.route,
    CARBON.route,
    null,
  ]);

  const draft = changeRoute(
    withRows(draftOfRule({ kind: 'addresses', addresses: ['192.0.2.1'] }), [
      nn,
    ]),
    nn,
    { policy: 'limit' },
  );

  expect(
    ruleOfDraft(
      changeRoute(draft, EVERY, { policy: 'allow' }),
      { kind: 'addresses', addresses: [] },
      NOW,
    ),
  ).toBe('Type a number of requests for /v1/predict/carbon nn.');
});

test('a row held to limits starts from the ones it followed', () => {
  let draft = withRows(
    draftOfRule({ kind: 'addresses', addresses: [] }),
    ROUTES,
  );
  draft = changeRoute(draft, EVERY, { windowMs: HOUR, text: '5' });
  draft = changeRoute(draft, CARBON, { policy: 'limit' });
  draft = changeRoute(draft, EVERY, { windowMs: HOUR, text: '9' });

  expect(draft.routes.map(({ limits }) => limits)).toStrictEqual([
    { [HOUR]: '9' },
    { [HOUR]: '5' },
    {},
  ]);
});

test('a line needs a token as the one above it, until it is ticked otherwise', () => {
  const nn = { route: CARBON.route, part: 'nn' };
  let draft = withRows(draftOfRule({ kind: 'addresses', addresses: [] }), [
    CARBON,
    nn,
    PROTON,
  ]);
  const tokens = () => {
    const said: Array<[boolean | null, boolean]> = [];
    for (const row of draft.routes) {
      said.push([row.needsToken, needsTokenOf(draft, row)]);
    }
    return said;
  };

  draft = changeRoute(draft, nn, { needsToken: true });

  expect(tokens()).toStrictEqual([
    [false, false],
    [null, false],
    [true, true],
    [null, false],
  ]);

  draft = changeRoute(draft, CARBON, { needsToken: true });
  // Ticked as its route says, the part follows its route again.
  draft = changeRoute(draft, nn, { needsToken: true });
  draft = changeRoute(draft, EVERY, { needsToken: true });

  expect(tokens()).toStrictEqual([
    [true, true],
    [true, true],
    [null, true],
    [null, true],
  ]);
  expect(
    ruleOfDraft(draft, { kind: 'addresses', addresses: [] }, NOW),
  ).toMatchObject({
    routes: [
      { route: null, part: null, policy: 'block', needsToken: true },
      { route: CARBON.route, part: null, policy: null, needsToken: true },
    ],
  });
});

test('a line is added on request, once, and removed; every route keeps its line', () => {
  const nn = { route: CARBON.route, part: 'nn' };
  const edited = { kind: 'addresses' as const, addresses: ['192.0.2.1'] };
  const fresh = draftOfRule(edited);
  const added = addRow(fresh, nn);

  expect(fresh.routes).toHaveLength(1);
  expect(added.routes.at(-1)).toStrictEqual({
    ...nn,
    needsToken: null,
    policy: 'none',
    limits: {},
  });
  expect(addRow(added, nn)).toBe(added);
  // Added and left as it came, it says nothing: it is not sent.
  expect(ruleOfDraft(added, edited, NOW)).toMatchObject({
    routes: [{ ...EVERY, policy: 'block', limits: [], needsToken: false }],
  });
  expect(removeRow(added, nn).routes).toStrictEqual(fresh.routes);
  expect(removeRow(added, EVERY)).toBe(added);
});

function withRows(
  draft: RuleDraft,
  places: ReadonlyArray<{ route: string; part: string | null }>,
): RuleDraft {
  let withAll = draft;
  for (const place of places) withAll = addRow(withAll, place);
  return withAll;
}
