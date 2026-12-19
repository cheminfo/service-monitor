import { expect, test } from 'vitest';

import type { AccessResponse } from '../types.ts';

import { openStore } from './fixtures.ts';
import { addRule, everywhere, ruleEveryone, serve } from './guardedServer.ts';

test('a host name follows its addresses, and keeps them when it is not found', async () => {
  const store = await openStore();
  const { access } = store;
  ruleEveryone(store, everywhere('block'));
  const lab = addRule(
    store,
    'Lab',
    ['lab.example.org', '192.0.2.0/24'],
    'allow',
  );
  const verdict = (address: string) =>
    access.decide({ address }, Date.now()).verdict;

  expect(verdict('198.51.100.7')).toBe('block');

  await access.hosts.refresh(async () => ['2001:db8:0:1::5', '198.51.100.7']);

  expect(access.hosts.list()).toMatchObject([
    {
      host: 'lab.example.org',
      addresses: ['198.51.100.7', '2001:db8:0:1::5'],
      error: null,
    },
  ]);
  expect(verdict('198.51.100.7')).toBe('allow');
  expect(verdict('198.51.100.8')).toBe('block');
  // An IPv6 machine picks the end of its address: its /64 is named.
  expect(verdict('2001:db8:0:1::9')).toBe('allow');
  expect(verdict('2001:db8:0:2::5')).toBe('block');

  await access.hosts.refresh(async () => {
    throw Object.assign(new Error('no'), { code: 'ENOTFOUND' });
  });

  expect(access.hosts.list()).toMatchObject([
    {
      addresses: ['198.51.100.7', '2001:db8:0:1::5'],
      error: 'no address has this name',
    },
  ]);
  expect(verdict('198.51.100.7')).toBe('allow');

  await access.hosts.refresh(async () => ['198.51.100.8']);

  expect(verdict('198.51.100.7')).toBe('block');
  expect(verdict('198.51.100.8')).toBe('allow');

  access.rules.remove(lab.id);
  await access.hosts.refresh();

  expect(access.hosts.list()).toStrictEqual([]);
});

test('a host name is looked up as its rule is written', async () => {
  const store = await openStore();
  const fastify = await serve(store);
  const created = await fastify.inject({
    method: 'POST',
    url: '/v1/monitor/access/rules',
    payload: {
      kind: 'addresses',
      label: 'Machines',
      addresses: ['localhost', 'nowhere.invalid'],
      routes: everywhere('allow'),
    },
  });

  expect(created.statusCode).toBe(201);

  const answer = await fastify.inject('/v1/monitor/access');
  const [localhost, nowhere] = answer.json<AccessResponse>().hosts;

  expect(localhost).toMatchObject({ host: 'localhost', error: null });
  expect(localhost?.addresses.length).toBeGreaterThan(0);
  expect(nowhere).toMatchObject({ host: 'nowhere.invalid', addresses: [] });
  expect(nowhere?.error).not.toBeNull();
});
