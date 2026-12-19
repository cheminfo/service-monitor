import { expect, test } from 'vitest';

import type { AccessRule } from '../../types.ts';
import { draftOfLimits, limitsOfDraft, windowsOf } from '../limitDraft.ts';
import { changeRoute, draftOfRule, ruleOfDraft } from '../ruleDraft.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = 1_790_000_000_000;
const ROUTES = ['/v1/predict/carbon', '/v1/predict/proton'];

const RULE: AccessRule = {
  id: 4,
  kind: 'addresses',
  label: 'Lab',
  addresses: ['192.0.2.0/24', 'lab.example.org'],
  hint: null,
  routes: [
    {
      route: '/v1/predict/proton',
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

test('limits are read into their fields and back, the shortest window first', () => {
  const limits = [
    { requests: 100, windowMs: HOUR },
    { requests: 1000, windowMs: DAY },
  ];
  const draft = draftOfLimits(limits);

  expect(draft).toStrictEqual({ [HOUR]: '100', [DAY]: '1000' });
  expect(limitsOfDraft({ ...draft, [5 * MINUTE]: ' 5 ' })).toStrictEqual([
    { requests: 5, windowMs: 5 * MINUTE },
    ...limits,
  ]);
  expect(limitsOfDraft({ [HOUR]: '', [DAY]: '  ' })).toStrictEqual([]);
});

test('a window the form does not offer is shown in its place', () => {
  expect(windowsOf([])).toStrictEqual([
    5 * MINUTE,
    15 * MINUTE,
    HOUR,
    6 * HOUR,
    DAY,
    7 * DAY,
    30 * DAY,
  ]);
  expect(
    windowsOf([
      { routes: [{ limits: [{ requests: 9, windowMs: 10 * MINUTE }] }] },
    ]),
  ).toStrictEqual([
    5 * MINUTE,
    10 * MINUTE,
    15 * MINUTE,
    HOUR,
    6 * HOUR,
    DAY,
    7 * DAY,
    30 * DAY,
  ]);
});

test('a field that is not a whole number above 0 is named', () => {
  expect(limitsOfDraft({ [HOUR]: 'many' })).toBe(
    '"many" in 1 h is not a number of requests.',
  );
  expect(limitsOfDraft({ [DAY]: '0' })).toBe(
    '"0" in 24 h is not a number of requests.',
  );
  expect(limitsOfDraft({ [7 * DAY]: '1.5' })).toBe(
    '"1.5" in 7 days is not a number of requests.',
  );
});

test('a rule gets a row for every route, and sends back the ones it names', () => {
  const draft = draftOfRule(RULE, ROUTES);

  expect(draft).toStrictEqual({
    kind: 'addresses',
    label: 'Lab',
    addresses: '192.0.2.0/24\nlab.example.org',
    routes: [
      { route: null, policy: 'none', limits: {} },
      { route: '/v1/predict/carbon', policy: 'none', limits: {} },
      {
        route: '/v1/predict/proton',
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
    routes: RULE.routes,
    limitScope: 'address',
    note: 'course of spring',
    expiresAt: NOW + DAY,
  });
});

test('a rule on a route no longer guarded keeps its row', () => {
  const draft = draftOfRule(RULE, ['/v1/predict/carbon']);

  expect(draft.routes.at(-1)).toStrictEqual({
    route: '/v1/predict/proton',
    policy: 'limit',
    limits: { [HOUR]: '50' },
  });
});

test('each route holds limits of its own; a number typed turns its row to limits', () => {
  let draft = draftOfRule({ kind: 'token', addresses: [] }, ROUTES);
  draft = changeRoute(draft, null, { policy: 'block' });
  draft = changeRoute(draft, '/v1/predict/carbon', { policy: 'allow' });
  draft = changeRoute(draft, '/v1/predict/proton', {
    windowMs: 5 * MINUTE,
    text: '5',
  });
  draft = changeRoute(draft, '/v1/predict/proton', {
    windowMs: DAY,
    text: '20',
  });
  draft = changeRoute(draft, '/v1/unknown', { policy: 'allow' });

  expect(
    ruleOfDraft(
      { ...draft, label: 'Acme', expiry: 'week' },
      {
        kind: 'token',
        addresses: [],
      },
      NOW,
    ),
  ).toStrictEqual({
    kind: 'token',
    label: 'Acme',
    addresses: [],
    routes: [
      { route: null, policy: 'block', limits: [] },
      { route: '/v1/predict/carbon', policy: 'allow', limits: [] },
      {
        route: '/v1/predict/proton',
        policy: 'limit',
        limits: [
          { requests: 5, windowMs: 5 * MINUTE },
          { requests: 20, windowMs: DAY },
        ],
      },
    ],
    limitScope: 'rule',
    note: '',
    expiresAt: NOW + 7 * DAY,
  });
});

test('a rule that says nothing, or a limit without a number, is refused in words', () => {
  const edited = { kind: 'addresses' as const, addresses: ['198.51.100.7'] };
  const draft = draftOfRule(edited, ROUTES);

  expect(draft.addresses).toBe('198.51.100.7');
  expect(draft.limitScope).toBe('address');
  expect(ruleOfDraft(draft, edited, NOW)).toBe(
    'Type a number of requests for every route.',
  );
  expect(
    ruleOfDraft(changeRoute(draft, null, { policy: 'none' }), edited, NOW),
  ).toBe('Say what the rule allows on one route.');
  expect(
    ruleOfDraft(
      changeRoute(draft, null, { windowMs: HOUR, text: 'x' }),
      edited,
      NOW,
    ),
  ).toBe('"x" in 1 h is not a number of requests.');
});
