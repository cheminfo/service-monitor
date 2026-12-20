import { expect, test } from 'vitest';

import { viewRules } from '../access/accessCounts.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';
import { addRule, addToken } from './guardedServer.ts';

test('the rules are listed in the order they are tried', async () => {
  const store = await openStore();
  addRule(store, 'A campus', ['192.0.2.0/24'], 'allow');
  addRule(store, 'B machine', ['b.example.org'], 'allow');
  addRule(store, 'C library', ['192.0.2.128/25', '2001:db8::/32'], 'allow');
  addRule(store, 'D address', ['192.0.2.200'], 'block');
  await addToken(store, 'Z token', 'allow');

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

test('a rule says which tokens may be used from its addresses', async () => {
  const store = await openStore();
  addRule(store, 'Campus', ['192.0.2.0/24'], 'allow');
  addRule(store, 'Home', ['home.example.org'], 'allow');
  await store.access.hosts.refresh(async () => ['198.51.100.7']);
  const now = Date.now();
  await addToken(store, 'Anywhere', 'allow');
  await addToken(store, 'Ended', 'allow', { expiresAt: now - 1 });
  await addToken(store, 'Home only', 'allow', { addresses: ['198.51.100.7'] });
  await addToken(store, 'One machine', 'allow', { addresses: ['192.0.2.9'] });
  const labels = new Map<number, string>();
  const tokens: Record<string, Array<string | undefined>> = {};
  const rules = viewRules(store, 0, now, now);
  for (const { id, label } of rules) labels.set(id, label);
  for (const { label, tokenIds } of rules) {
    tokens[label] = tokenIds.map((id) => labels.get(id));
  }

  expect(tokens).toStrictEqual({
    Anywhere: [],
    Ended: [],
    'Home only': [],
    'One machine': [],
    Home: ['Anywhere', 'Home only'],
    Campus: ['Anywhere', 'One machine'],
    Everyone: ['Anywhere', 'Home only', 'One machine'],
  });
});

function labelsOf(store: MonitorStore): string[] {
  const now = Date.now();
  return viewRules(store, 0, now, now).map(({ label }) => label);
}
