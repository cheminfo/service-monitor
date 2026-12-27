import { expect, onTestFinished, test } from 'vitest';

import { createAccount } from '../accounts.ts';
import { syncEnvReader } from '../envReader.ts';
import { verifyPassword } from '../password.ts';
import { AccountStore } from '../store/AccountStore.ts';

import { recorder } from './envAdminFixture.ts';

async function openStore(): Promise<AccountStore> {
  const store = await AccountStore.open(':memory:');
  onTestFinished(() => store.close());
  return store;
}

test('the reader is created once, and keeps its hash while its password does', async () => {
  const store = await openStore();
  const { log, lines } = recorder();
  const env = { READER_USERNAME: ' Client ', READER_PASSWORD: 'short' };

  const created = await syncEnvReader(store, log, env);

  expect(created).toMatchObject({
    username: 'client',
    role: 'read',
    envManaged: false,
  });

  const hash = store.byUsername('client')?.passwordHash;
  await syncEnvReader(store, log, env);

  expect(store.byUsername('client')?.passwordHash).toBe(hash);
  expect(store.count()).toBe(1);
  expect(lines).toStrictEqual([
    ['info', 'created the reader the .env defines', { username: 'client' }],
  ]);
});

test('a new READER_PASSWORD replaces the old one', async () => {
  const store = await openStore();
  const { log } = recorder();
  await syncEnvReader(store, log, { READER_PASSWORD: 'the old one' });
  await syncEnvReader(store, log, { READER_PASSWORD: 'the new one' });
  const hash = store.byUsername('reader')?.passwordHash ?? '';

  await expect(verifyPassword('the new one', hash)).resolves.toBe(true);
  await expect(verifyPassword('the old one', hash)).resolves.toBe(false);
});

test('an account that does more than read is left as it is', async () => {
  const store = await openStore();
  const { log, lines } = recorder();
  const admin = await createAccount(store, {
    username: 'admin',
    password: 'the password',
    role: 'admin',
  });

  await expect(
    syncEnvReader(store, log, {
      READER_USERNAME: 'admin',
      READER_PASSWORD: 'another one',
    }),
  ).resolves.toBeNull();

  expect(store.byUsername('admin')).toStrictEqual(admin);
  expect(lines[0]?.[0]).toBe('warn');
});

test('no reader is defined without a password, and a bad username is named', async () => {
  const store = await openStore();
  const { log } = recorder();

  await expect(
    syncEnvReader(store, log, { READER_USERNAME: 'client' }),
  ).resolves.toBeNull();
  expect(store.count()).toBe(0);
  await expect(
    syncEnvReader(store, log, { READER_USERNAME: 'a', READER_PASSWORD: 'b' }),
  ).rejects.toThrow('READER_USERNAME or READER_PASSWORD: ');
});
