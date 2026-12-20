import { expect, test } from 'vitest';

import { checkRefusalMessage, checkRule } from '../access/accessInput.ts';
import type { AccessRuleInput } from '../types.ts';

import { openStore } from './fixtures.ts';
import {
  addRule,
  checked,
  everywhere,
  on,
  ruleEveryone,
} from './guardedServer.ts';

const NOW = 1_790_000_000_000;
const MINUTE = 60_000;
const DAY = 86_400_000;

const LAB: Omit<AccessRuleInput, 'routes'> = {
  kind: 'addresses',
  label: 'Lab',
  addresses: ['192.0.2.0/24'],
};

test('a rule is checked before it is written', () => {
  const problem = (input: Partial<AccessRuleInput>) =>
    checkRule({ ...LAB, routes: everywhere('allow'), ...input });

  expect(problem({ addresses: ['192.0.2'] })).toBe(
    '"192.0.2" is not an address, a range such as 192.0.2.0/24, nor a host name.',
  );
  expect(problem({ addresses: [] })).toBe(
    'A rule of addresses needs a range or a host name.',
  );
  expect(problem({ label: ' ' })).toBe(
    'A rule of addresses needs a label saying whose it is.',
  );
  expect(problem({ kind: 'token', label: ' ' })).toBe(
    'A token needs a label saying whose it is.',
  );
  expect(problem({ routes: [] })).toBe(
    'A rule of addresses covers at least one route.',
  );
  expect(problem({ kind: 'everyone', routes: [on('/a', 'allow')] })).toBe(
    'The rule of everyone covers every route.',
  );
  expect(problem({ routes: [on('/a', 'allow'), on('/a', 'block')] })).toBe(
    '/a is there twice.',
  );
  expect(problem({ routes: [on('/a', [])] })).toBe(
    '/a is limited, but has no limit.',
  );
  expect(
    problem({ routes: everywhere([{ requests: 10, windowMs: 500 }]) }),
  ).toBe('A limit window lasts from one second to 31 days.');
  expect(
    problem({ routes: everywhere([{ requests: 0, windowMs: MINUTE }]) }),
  ).toBe('A limit counts at least one request.');
  expect(
    problem({
      routes: everywhere([
        { requests: 60, windowMs: MINUTE },
        { requests: 70, windowMs: MINUTE },
      ]),
    }),
  ).toBe('Two limits have the same window.');
});

test('a rule is settled: addresses once, limits and routes in order', () => {
  expect(
    checkRule({
      kind: 'addresses',
      label: ' Lab ',
      addresses: ['192.0.2.7/24', 'LAB.example.org.', '192.0.2.0/24'],
      routes: [
        on('/b', 'block'),
        on(null, [
          { requests: 20, windowMs: DAY },
          { requests: 5, windowMs: 5 * MINUTE },
        ]),
      ],
    }),
  ).toStrictEqual({
    kind: 'addresses',
    label: 'Lab',
    addresses: ['192.0.2.0/24', 'lab.example.org'],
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
      { route: '/b', part: null, policy: 'block', limits: [] },
    ],
    limitScope: 'address',
    note: '',
    expiresAt: null,
  });
  expect(
    checkRule({ kind: 'token', label: 'Lab', routes: everywhere('allow') }),
  ).toMatchObject({ addresses: [], limitScope: 'rule' });
  expect(
    checkRule({
      kind: 'everyone',
      label: 'x',
      addresses: ['192.0.2.1'],
      expiresAt: NOW,
      limitScope: 'rule',
      routes: everywhere('allow'),
    }),
  ).toMatchObject({
    label: 'Everyone',
    addresses: [],
    expiresAt: null,
    limitScope: 'address',
  });
  expect(checkRefusalMessage({ refusalMessage: ' ' })).toBeNull();
  expect(checkRefusalMessage({ refusalMessage: ' Write. ' })).toBe('Write.');
});

test('rules are added, changed and removed, one for each address', async () => {
  const { access } = await openStore();
  const [everyone] = access.rules.list();

  expect(everyone).toMatchObject({
    kind: 'everyone',
    routes: [{ route: null, policy: 'allow', limits: [] }],
    updatedAt: null,
  });

  const lab = checked({ ...LAB, routes: everywhere('allow') });
  const added = access.rules.add(lab, 'alice', NOW);

  expect(added).toStrictEqual({
    ...lab,
    id: 2,
    hint: null,
    createdAt: NOW,
    updatedAt: NOW,
    changedBy: 'alice',
  });
  expect(access.rules.add({ ...lab, label: 'Twice' }, null, NOW)).toBe(
    '192.0.2.0/24 is already in the rule "Lab": change that one.',
  );

  const block = checked({ ...LAB, routes: everywhere('block') });

  expect(access.rules.change(2, block, 'bob', NOW + 1)).toStrictEqual({
    ...block,
    id: 2,
    hint: null,
    createdAt: NOW,
    updatedAt: NOW + 1,
    changedBy: 'bob',
  });

  // A rule keeps its kind, and everyone's stays.
  const token = checked({ kind: 'token', label: 'T', routes: block.routes });

  expect(access.rules.change(2, token, null, NOW)).toBeUndefined();
  expect(access.rules.remove(everyone?.id ?? 0)).toBe(false);
  expect(access.rules.remove(2)).toBe(true);
  expect(access.rules.remove(2)).toBe(false);
  expect(access.rules.list()).toHaveLength(1);
});

test('the most specific rule that covers the route and has not ended decides', async () => {
  const store = await openStore();
  ruleEveryone(store, [
    on(null, [
      { requests: 5, windowMs: 5 * MINUTE },
      { requests: 20, windowMs: DAY },
    ]),
    on('/heavy', 'block'),
  ]);
  addRule(store, 'Campus', ['192.0.2.0/24', '2001:db8::/32'], 'allow');
  addRule(
    store,
    'Library',
    ['192.0.2.128/25'],
    [on('/items', [{ requests: 100, windowMs: DAY }])],
  );
  addRule(store, 'Scanner', ['192.0.2.200'], 'block', { expiresAt: NOW });
  const said = (address: string, route: string, now = NOW - 1) => {
    const { verdict, reason, refusal } = store.access.decide(
      { address, route },
      now,
    );
    return [verdict, refusal, reason];
  };

  expect(said('::ffff:192.0.2.200', '/items')).toStrictEqual([
    'block',
    'blocked',
    '"Scanner" is refused.',
  ]);
  expect(said('192.0.2.200', '/items', NOW)).toStrictEqual([
    'limit',
    null,
    '"Library" is held to 100 requests every day, each address.',
  ]);
  // The library's rule says nothing of this route: the campus's does.
  expect(said('192.0.2.200', '/heavy', NOW)).toStrictEqual([
    'allow',
    null,
    '"Campus" is served without limit.',
  ]);
  expect(said('2001:db8::7', '/heavy')[0]).toBe('allow');
  expect(said('203.0.113.9', '/items')).toStrictEqual([
    'limit',
    null,
    'No rule names this address: everyone is held to 5 requests every 5 minutes and 20 every day, each address.',
  ]);
  expect(said('203.0.113.9', '/heavy')).toStrictEqual([
    'block',
    'unlisted',
    'No rule names this address: everyone is refused.',
  ]);
});
