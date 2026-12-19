import { expect, test } from 'vitest';

import type { AccessRuleInput } from '../types.ts';

import { openStore } from './fixtures.ts';
import { addRule, everywhere, serve } from './guardedServer.ts';

const NOW = 1_790_000_000_000;
const MINUTE = 60_000;

const LAB: Omit<AccessRuleInput, 'routes'> = {
  kind: 'addresses',
  label: 'Lab',
  addresses: ['192.0.2.0/24'],
};

test('the rules a service starts with are written once', async () => {
  const { access } = await openStore();
  const limits = [{ requests: 5, windowMs: 5 * MINUTE }];
  const initial: AccessRuleInput[] = [
    { kind: 'everyone', routes: everywhere(limits) },
    { ...LAB, routes: everywhere('allow') },
  ];

  expect(() =>
    access.rules.seed([{ ...LAB, addresses: [], routes: [] }], NOW),
  ).toThrow('A rule of addresses needs a range or a host name.');

  access.rules.seed(initial, NOW);

  const rules = access.rules.list();

  expect(rules).toHaveLength(2);
  expect(rules[0]?.routes[0]?.limits).toStrictEqual(limits);
  expect(rules[1]).toMatchObject({ label: 'Lab', changedBy: null });

  // Removed by the operator, it stays so after a restart.
  access.rules.remove(rules[1]?.id ?? 0);
  access.rules.seed(initial, NOW + 1);

  expect(access.rules.list()).toHaveLength(1);
});

test('the rules of an operator are never replaced by the first ones', async () => {
  const store = await openStore();
  addRule(store, 'Mine', ['198.51.100.1'], 'allow');
  store.access.rules.seed(
    [{ kind: 'everyone', routes: everywhere('block') }],
    NOW,
  );

  expect(store.access.rules.list()[0]?.routes[0]?.policy).toBe('allow');
});

test('the service starts with the rules of its host', async () => {
  const store = await openStore();
  await serve(store, {
    initialRules: [
      {
        kind: 'everyone',
        routes: everywhere([{ requests: 5, windowMs: 5 * MINUTE }]),
      },
      {
        kind: 'addresses',
        label: 'Campus',
        addresses: ['192.0.2.0/24'],
        routes: everywhere('allow'),
      },
    ],
  });

  expect(store.access.rules.list()).toMatchObject([
    { kind: 'everyone', routes: [{ policy: 'limit' }] },
    { label: 'Campus', routes: [{ policy: 'allow' }] },
  ]);
});
