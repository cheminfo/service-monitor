// @vitest-environment jsdom
import { expect, test } from 'vitest';

import { OperatorAccountsPage } from '../OperatorAccountsPage.tsx';

import { mount } from './dom.ts';
import { fakeAccounts } from './fakeAccounts.ts';

test('nobody signed in is asked to, and told what the page is for', async () => {
  const { store } = fakeAccounts();

  const host = await mount(<OperatorAccountsPage store={store} />);

  expect(host.querySelector('[data-testid="sign-in"]')).not.toBeNull();
  expect(host.querySelector('.accounts-note')?.textContent).toBe(
    'The accounts that sign in here.',
  );
  expect(host.querySelector('[data-testid="accounts-page"]')).toBeNull();
});

test('the site says what signing in gives access to in its own words', async () => {
  const { store } = fakeAccounts();

  const host = await mount(
    <OperatorAccountsPage store={store} note="The accounts of the chemists." />,
  );

  expect(host.querySelector('.accounts-note')?.textContent).toBe(
    'The accounts of the chemists.',
  );
});

test('an account that is not an administrator is told so, whatever it may write', async () => {
  const { store } = fakeAccounts('write');

  const host = await mount(<OperatorAccountsPage store={store} />);

  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    'This page is for administrators, and ada is not one.',
  );
  expect(host.querySelector('[data-testid="accounts-page"]')).toBeNull();
});

test('an administrator sees the accounts that sign in', async () => {
  const { store, asked } = fakeAccounts('admin');

  const host = await mount(<OperatorAccountsPage store={store} />);

  expect(host.querySelector('[data-testid="accounts-page"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="sign-in"]')).toBeNull();
  expect(asked).toContain('GET /users');
});
