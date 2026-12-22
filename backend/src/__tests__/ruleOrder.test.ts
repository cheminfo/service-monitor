import { expect, test } from 'vitest';

import { checkAddress, viewRules } from '../access/accessCounts.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';
import { addRule, addToken, on, ruleEveryone } from './guardedServer.ts';

const NOW = 1_790_000_000_000;
const LINE = { route: '/items', part: 'full' };

test('a rule refuses what it does not allow', async () => {
  const store = await openStore();
  ruleEveryone(store, [on('/items', 'allow')]);
  addRule(store, 'Lab', ['192.0.2.0/24'], [on('/heavy', 'allow')]);
  addRule(store, 'Bot', ['198.51.100.0/24'], []);
  const saidOf = (address: string) => {
    const said: string[] = [];
    for (const route of ['/items', '/heavy']) {
      said.push(store.access.decide({ address, route }, NOW).reason);
    }
    return said;
  };

  expect(store.access.rules.list()[0]?.routes).toStrictEqual([
    { route: null, part: null, policy: 'block', limits: [] },
    { route: '/items', part: null, policy: 'allow', limits: [] },
  ]);
  expect(saidOf('203.0.113.9')).toStrictEqual([
    'No rule names this address: everyone is served without limit.',
    'No rule names this address: everyone is refused.',
  ]);
  expect(saidOf('192.0.2.1')).toStrictEqual([
    '"Lab" is refused.',
    '"Lab" is served without limit.',
  ]);
  expect(saidOf('198.51.100.1')).toStrictEqual([
    '"Bot" is refused.',
    '"Bot" is refused.',
  ]);
});

test('the rules are listed in the order they are tried', async () => {
  const store = await openStore();
  const campus = addRule(store, 'A campus', ['192.0.2.0/24'], 'allow');
  addRule(store, 'B machine', ['b.example.org'], 'allow');
  addRule(store, 'C library', ['192.0.2.128/25', '2001:db8::/32'], 'allow');
  addRule(store, 'D address', ['192.0.2.200'], 'block');
  declareLine(store);
  await addToken(store, 'Z token', campus, LINE);

  // A host name not looked up yet names no address.
  expect(labelsOf(store)).toStrictEqual([
    'Z token',
    'D address',
    'C library',
    'A campus',
    'B machine',
    'Everyone',
  ]);

  await store.access.hosts.refresh(async () => ['198.51.100.7']);

  expect(labelsOf(store)).toStrictEqual([
    'Z token',
    'B machine',
    'D address',
    'C library',
    'A campus',
    'Everyone',
  ]);
});

test('a disabled rule is tried after the others, and names no address', async () => {
  const store = await openStore();
  const campus = addRule(store, 'Campus', ['192.0.2.0/24'], 'allow');
  const machine = addRule(store, 'Machine', ['192.0.2.9'], 'block');
  declareLine(store);
  await addToken(store, 'Alice', campus, LINE);
  const now = Date.now();

  expect(checkAddress(store, '192.0.2.9', now).routes[0]?.rule?.label).toBe(
    'Machine',
  );

  store.access.rules.disable(machine.id, true, null, now);
  const rules = viewRules(store, 0, now, now);

  expect(
    rules.map(({ label, parentId, disabled }) => [label, parentId, disabled]),
  ).toStrictEqual([
    ['Alice', campus.id, false],
    ['Campus', null, false],
    ['Machine', null, true],
    ['Everyone', null, false],
  ]);
  expect(checkAddress(store, '192.0.2.9', now).routes[0]?.rule?.label).toBe(
    'Campus',
  );
});

function declareLine(store: MonitorStore): void {
  store.access.declareRoutes([
    { route: LINE.route, part: null, needsToken: false },
    { ...LINE, needsToken: true },
  ]);
}

function labelsOf(store: MonitorStore): string[] {
  const now = Date.now();
  return viewRules(store, 0, now, now).map(({ label }) => label);
}
