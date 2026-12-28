// @vitest-environment jsdom
import type { AccountRole } from 'service-accounts-frontend';
import { expect, test, vi } from 'vitest';

import type { OperatorAccountMenuProps } from '../OperatorAccountMenu.tsx';
import { OperatorAccountMenu } from '../OperatorAccountMenu.tsx';

import { click, mount } from './dom.ts';
import { fakeAccounts } from './fakeAccounts.ts';

/**
 * The menu of an account, on a session already read from a fake server.
 * @param signedIn - What the account signed in may do, when one is.
 * @param more - What else the site gives the menu.
 * @returns The bar, and what the menu asked and called.
 */
async function menu(
  signedIn?: AccountRole,
  more: Partial<OperatorAccountMenuProps> = {},
) {
  const { store } = fakeAccounts(signedIn);
  await store.load();
  const href = vi.fn((page: string) => `/base/${page}`);
  const onOpen = vi.fn();
  const host = await mount(
    <OperatorAccountMenu store={store} href={href} onOpen={onOpen} {...more} />,
  );
  return { host, href, onOpen };
}

/**
 * The entries of the menu the account opens, in their order.
 * @returns Their text.
 */
function menuItems(): string[] {
  const items: string[] = [];
  for (const item of document.querySelectorAll(
    '.account-menu .bp6-menu-item',
  )) {
    items.push(item.textContent?.trim() ?? '');
  }
  return items;
}

/**
 * One entry of the open menu.
 * @param text - What the entry says.
 * @returns The entry, when the menu has one.
 */
function menuItem(text: string): Element | undefined {
  for (const item of document.querySelectorAll(
    '.account-menu .bp6-menu-item',
  )) {
    if (item.textContent?.trim() === text) return item;
  }
  return undefined;
}

test('a site whose server has no operator draws no account at all', async () => {
  const host = await mount(
    <OperatorAccountMenu
      store={undefined}
      href={() => '/never'}
      onOpen={() => undefined}
    />,
  );

  expect(host.innerHTML).toBe('');
});

test('nobody signed in, the bar shows no account', async () => {
  const { host } = await menu();

  expect(host.innerHTML).toBe('');
});

test('an account that only reads has the System page and Sign out', async () => {
  const { host } = await menu('read');

  await click(host.querySelector('button.account-button'));

  expect(menuItems()).toStrictEqual(['System', 'Sign out']);
});

test('an administrator also has the Accounts page', async () => {
  const { host } = await menu('admin');

  await click(host.querySelector('button.account-button'));

  expect(menuItems()).toStrictEqual(['System', 'Accounts', 'Sign out']);
});

test('each entry is a link to its page and opens it in the app', async () => {
  const { host, onOpen } = await menu('admin');

  await click(host.querySelector('button.account-button'));
  const system = document.querySelector('.account-menu a[href="/base/system"]');
  const accounts = document.querySelector(
    '.account-menu a[href="/base/accounts"]',
  );

  expect(system?.textContent?.trim()).toBe('System');
  expect(accounts?.textContent?.trim()).toBe('Accounts');

  await click(system);
  await click(host.querySelector('button.account-button'));
  await click(document.querySelector('.account-menu a[href="/base/accounts"]'));

  expect(onOpen.mock.calls).toStrictEqual([['system'], ['accounts']]);
});

test('a site that lists System in its bar offers an administrator Accounts alone', async () => {
  const { host } = await menu('admin', { pages: ['accounts'] });

  await click(host.querySelector('button.account-button'));

  expect(menuItems()).toStrictEqual(['Accounts', 'Sign out']);
});

test('a site that lists System in its bar leaves an account that reads with Sign out', async () => {
  const { host } = await menu('read', { pages: ['accounts'] });

  await click(host.querySelector('button.account-button'));

  expect(menuItems()).toStrictEqual(['Sign out']);
});

test('signing out tells the site, which leaves the pages that need an account', async () => {
  const onSignedOut = vi.fn();
  const { host } = await menu('write', { onSignedOut });

  await click(host.querySelector('button.account-button'));
  await click(menuItem('Sign out'));

  expect(onSignedOut).toHaveBeenCalledOnce();
});
