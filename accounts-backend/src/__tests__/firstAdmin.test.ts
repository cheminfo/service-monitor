import { expect, onTestFinished, test } from 'vitest';

import { createAccount } from '../accounts.ts';
import { verifyPassword } from '../password.ts';
import { AccountStore } from '../store/AccountStore.ts';

import {
  signIn,
  signedInAs,
  start,
  startFirstAdmin,
  storePath,
} from './envAdminFixture.ts';

test('the first account is created from the .env, an administrator like any other', async () => {
  const store = await AccountStore.open(':memory:');
  const { lines, created } = await startFirstAdmin(store, {
    ADMIN_USERNAME: ' Luc ',
    ADMIN_PASSWORD: 'the first password',
  });

  expect(created).toStrictEqual({
    id: 1,
    username: 'luc',
    role: 'admin',
    envManaged: false,
    createdAt: expect.any(Number),
    passwordChangedAt: created?.createdAt,
    lastSignInAt: null,
  });
  await expect(
    verifyPassword('the first password', store.byId(1)?.passwordHash ?? ''),
  ).resolves.toBe(true);
  expect(lines).toStrictEqual([
    [
      'info',
      'created the first administrator, from the .env',
      { username: 'luc' },
    ],
  ]);
});

test('a password changed on the page survives the next start, and so does its session', async () => {
  const path = storePath();
  const env = { ADMIN_PASSWORD: 'the first password' };
  const first = await AccountStore.open(path);
  const before = await startFirstAdmin(first, env);
  const login = await signIn(before.app, 'admin', 'the first password');
  const changed = await before.app.inject({
    method: 'POST',
    url: '/v1/account/password',
    cookies: login.cookies,
    payload: {
      currentPassword: 'the first password',
      newPassword: 'chosen on the page',
    },
  });
  first.close();

  const second = await AccountStore.open(path);
  onTestFinished(() => second.close());
  const after = await startFirstAdmin(second, env);
  const withFirst = await signIn(after.app, 'admin', 'the first password');
  const withChosen = await signIn(after.app, 'admin', 'chosen on the page');

  expect(changed.statusCode).toBe(200);
  expect(after.created).toBeNull();
  expect(after.lines).toStrictEqual([]);
  expect([withFirst.statusCode, withChosen.statusCode]).toStrictEqual([
    401, 200,
  ]);
  await expect(
    signedInAs(after.app, changed.cookies[0]?.value ?? ''),
  ).resolves.toBe('admin');
});

test('once an account exists, another name or an unusable one in the .env changes nothing', async () => {
  const store = await AccountStore.open(':memory:');
  await createAccount(store, {
    username: 'luc',
    password: 'the password',
    role: 'admin',
  });
  const before = store.all();

  const another = await startFirstAdmin(store, {
    ADMIN_USERNAME: 'ada',
    ADMIN_PASSWORD: 'her password',
  });
  const unusable = await startFirstAdmin(store, {
    ADMIN_USERNAME: 'not a username',
    ADMIN_PASSWORD: 'a password',
  });

  expect([another.created, unusable.created]).toStrictEqual([null, null]);
  expect(store.all()).toStrictEqual(before);
});

test('the account syncEnvAdmin defined keeps its password, and is then changed on the page', async () => {
  const store = await AccountStore.open(':memory:');
  await start(store, { ADMIN_PASSWORD: 'the password' });
  const hash = store.byId(1)?.passwordHash;

  const { app } = await startFirstAdmin(store, {
    ADMIN_PASSWORD: 'another password',
  });
  const kept = store.byId(1);
  const login = await signIn(app, 'admin', 'the password');
  const changed = await app.inject({
    method: 'POST',
    url: '/v1/account/password',
    cookies: login.cookies,
    payload: {
      currentPassword: 'the password',
      newPassword: 'chosen on the page',
    },
  });

  expect([kept?.passwordHash, kept?.envManaged]).toStrictEqual([hash, false]);
  expect(changed.statusCode).toBe(200);
});

test('a forgotten password is set again with the ADMIN_TOKEN', async () => {
  const store = await AccountStore.open(':memory:');
  const { app } = await startFirstAdmin(
    store,
    { ADMIN_PASSWORD: 'forgotten' },
    'the-token-of-the-operator',
  );

  const changed = await app.inject({
    method: 'PATCH',
    url: '/v1/account/users/1',
    headers: { authorization: 'Bearer the-token-of-the-operator' },
    payload: { password: 'a new one' },
  });
  const login = await signIn(app, 'admin', 'a new one');

  expect([changed.statusCode, login.statusCode]).toStrictEqual([200, 200]);
});

test('without ADMIN_PASSWORD no first account is created, and the log warns once', async () => {
  const store = await AccountStore.open(':memory:');
  const { created, lines } = await startFirstAdmin(store, {
    ADMIN_PASSWORD: '',
  });

  expect(created).toBeNull();
  expect(store.count()).toBe(0);
  expect(lines).toStrictEqual([
    [
      'warn',
      'no account can sign in: set ADMIN_PASSWORD in .env and restart to create the administrator',
      undefined,
    ],
  ]);
});

test('an unusable ADMIN_USERNAME stops the first start, naming the variables', async () => {
  const store = await AccountStore.open(':memory:');

  await expect(
    startFirstAdmin(store, {
      ADMIN_USERNAME: 'not a username',
      ADMIN_PASSWORD: 'a password',
    }),
  ).rejects.toThrow(
    'ADMIN_USERNAME or ADMIN_PASSWORD: A username holds letters, digits, dots, dashes and underscores, and starts with a letter or a digit.',
  );
  expect(store.count()).toBe(0);
});
