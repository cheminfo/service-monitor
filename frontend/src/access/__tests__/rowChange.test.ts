import { expect, test } from 'vitest';

import { changeRoute, followedRow } from '../rowChange.ts';
import { draftOfRule, ruleOfDraft } from '../ruleDraft.ts';

const HOUR = 3_600_000;
const NOW = 1_790_000_000_000;
const CARBON = { route: '/v1/predict/carbon', part: null, needsToken: false };
const PROTON = { route: '/v1/predict/proton', part: null, needsToken: false };
const ROUTES = [CARBON, PROTON];
const EVERY = { route: null, part: null };

test('a part follows its route, then every route', () => {
  const hose = { route: CARBON.route, part: 'hose', needsToken: false };
  const nn = { route: CARBON.route, part: 'nn', needsToken: true };
  const guarded = [CARBON, hose, nn, PROTON];
  const followedBy = (change?: { policy: 'allow' | 'none' }) => {
    let draft = draftOfRule({ kind: 'addresses', addresses: [] }, guarded);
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
    draftOfRule({ kind: 'addresses', addresses: ['192.0.2.1'] }, guarded),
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
  let draft = draftOfRule({ kind: 'addresses', addresses: [] }, ROUTES);
  draft = changeRoute(draft, EVERY, { windowMs: HOUR, text: '5' });
  draft = changeRoute(draft, CARBON, { policy: 'limit' });
  draft = changeRoute(draft, EVERY, { windowMs: HOUR, text: '9' });

  expect(draft.routes.map(({ limits }) => limits)).toStrictEqual([
    { [HOUR]: '9' },
    { [HOUR]: '5' },
    {},
  ]);
});

test('the limits of a part that needs a token are for token holders, unless picked otherwise', () => {
  const nn = { route: CARBON.route, part: 'nn', needsToken: true };
  const held = [{ requests: 10, windowMs: HOUR }];
  const edited = {
    kind: 'addresses' as const,
    addresses: ['192.0.2.1'],
    routes: [
      {
        route: nn.route,
        part: nn.part,
        limits: held,
        policy: 'limit' as const,
        tokenOnly: true,
      },
    ],
  };
  const sentOf = (draft: ReturnType<typeof draftOfRule>) => {
    const rule = ruleOfDraft(draft, edited, NOW);
    return typeof rule === 'string' ? rule : rule.routes.at(-1);
  };
  const draft = draftOfRule(edited, [CARBON, nn, PROTON]);
  const fresh = draftOfRule({ kind: 'addresses', addresses: [] }, [CARBON, nn]);

  expect(sentOf(draft)).toStrictEqual({
    route: nn.route,
    part: 'nn',
    policy: 'limit',
    limits: held,
    tokenOnly: true,
  });
  expect(
    sentOf(changeRoute(draft, nn, { policy: 'limit', tokenOnly: false })),
  ).toStrictEqual({
    route: nn.route,
    part: 'nn',
    policy: 'limit',
    limits: held,
  });
  expect(
    sentOf(changeRoute(fresh, nn, { windowMs: HOUR, text: '3' })),
  ).toMatchObject({ part: 'nn', policy: 'limit', tokenOnly: true });
});
