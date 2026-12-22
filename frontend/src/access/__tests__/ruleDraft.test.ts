import { expect, test } from 'vitest';

import type { AccessRule } from '../../types.ts';
import { changeRoute } from '../rowChange.ts';
import { draftOfRule, ruleOfDraft } from '../ruleDraft.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = 1_790_000_000_000;
const CARBON = { route: '/v1/predict/carbon', part: null, needsToken: false };
const PROTON = { route: '/v1/predict/proton', part: null, needsToken: false };
const ROUTES = [CARBON, PROTON];
const EVERY = { route: null, part: null };

const RULE: AccessRule = {
  id: 4,
  kind: 'addresses',
  label: 'Lab',
  addresses: ['192.0.2.0/24', 'lab.example.org'],
  hint: null,
  isTokenKept: false,
  parentId: null,
  disabled: false,
  routes: [
    {
      route: '/v1/predict/proton',
      part: null,
      policy: 'limit',
      limits: [{ requests: 50, windowMs: HOUR }],
    },
  ],
  limitScope: 'address',
  note: 'course of spring',
  expiresAt: NOW + DAY,
  createdAt: NOW,
  updatedAt: NOW,
  changedBy: null,
};

test('a rule gets a row for every route, and sends back the ones it names', () => {
  const draft = draftOfRule(RULE, ROUTES);

  expect(draft).toStrictEqual({
    kind: 'addresses',
    label: 'Lab',
    addresses: '192.0.2.0/24\nlab.example.org',
    routes: [
      {
        ...EVERY,
        needsToken: false,
        tokenOnly: false,
        policy: 'block',
        limits: {},
      },
      { ...CARBON, tokenOnly: false, policy: 'none', limits: {} },
      {
        ...PROTON,
        tokenOnly: false,
        policy: 'limit',
        limits: { [HOUR]: '50' },
      },
    ],
    limitScope: 'address',
    expiry: 'keep',
    note: 'course of spring',
  });
  expect(ruleOfDraft(draft, RULE, NOW)).toStrictEqual({
    kind: 'addresses',
    label: 'Lab',
    addresses: ['192.0.2.0/24', 'lab.example.org'],
    routes: [{ ...EVERY, policy: 'block', limits: [] }, ...RULE.routes],
    limitScope: 'address',
    note: 'course of spring',
    expiresAt: NOW + DAY,
  });
});

test('a new rule that starts from a line covers that line alone', () => {
  const draft = draftOfRule(
    {
      kind: 'addresses',
      addresses: ['192.0.2.1'],
      routes: [{ ...EVERY, route: CARBON.route, policy: 'limit', limits: [] }],
    },
    ROUTES,
  );

  expect(draft.routes.map(({ policy }) => policy)).toStrictEqual([
    'block',
    'limit',
    'none',
  ]);
});

test('a rule on a route no longer guarded keeps its row', () => {
  const draft = draftOfRule(RULE, [CARBON]);

  expect(draft.routes.at(-1)).toStrictEqual({
    ...PROTON,
    tokenOnly: false,
    policy: 'limit',
    limits: { [HOUR]: '50' },
  });
});

test('each route holds limits of its own; a number typed turns its row to limits', () => {
  let draft = draftOfRule({ kind: 'addresses', addresses: [] }, ROUTES);
  draft = changeRoute(draft, EVERY, { policy: 'block' });
  draft = changeRoute(draft, CARBON, { policy: 'allow' });
  draft = changeRoute(draft, PROTON, {
    windowMs: 5 * MINUTE,
    text: '5',
  });
  draft = changeRoute(draft, PROTON, {
    windowMs: DAY,
    text: '20',
  });
  draft = changeRoute(
    draft,
    { route: '/v1/unknown', part: null },
    { policy: 'allow' },
  );

  expect(
    ruleOfDraft(
      { ...draft, label: 'Acme', expiry: 'week' },
      {
        kind: 'addresses',
        addresses: [],
      },
      NOW,
    ),
  ).toStrictEqual({
    kind: 'addresses',
    label: 'Acme',
    addresses: [],
    routes: [
      { ...EVERY, policy: 'block', limits: [] },
      {
        route: '/v1/predict/carbon',
        part: null,
        policy: 'allow',
        limits: [],
      },
      {
        route: '/v1/predict/proton',
        part: null,
        policy: 'limit',
        limits: [
          { requests: 5, windowMs: 5 * MINUTE },
          { requests: 20, windowMs: DAY },
        ],
      },
    ],
    limitScope: 'address',
    note: '',
    expiresAt: NOW + 7 * DAY,
  });
});

test('a new rule refuses everything; a limit without a number is refused in words', () => {
  const edited = { kind: 'addresses' as const, addresses: ['198.51.100.7'] };
  const draft = draftOfRule(edited, ROUTES);

  expect(draft.addresses).toBe('198.51.100.7');
  expect(draft.limitScope).toBe('address');
  expect(ruleOfDraft(draft, edited, NOW)).toMatchObject({
    routes: [{ ...EVERY, policy: 'block', limits: [] }],
  });
  expect(
    ruleOfDraft(changeRoute(draft, EVERY, { policy: 'limit' }), edited, NOW),
  ).toBe('Type a number of requests for every route.');
  expect(
    ruleOfDraft(
      changeRoute(draft, EVERY, { windowMs: HOUR, text: 'x' }),
      edited,
      NOW,
    ),
  ).toBe('"x" in 1 h is not a number of requests.');
});
