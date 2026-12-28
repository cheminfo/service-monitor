// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';

import { OperatorPage } from '../OperatorPage.tsx';

import { mount } from './dom.ts';
import { lastDrawn } from './drawn.ts';
import { API, fakeAccounts } from './fakeAccounts.ts';

vi.mock('../../page/ServiceMonitor.tsx', () => import('./monitorStub.tsx'));

test('a site whose server has no operator draws nothing, whatever page the address names', async () => {
  const { store } = fakeAccounts('admin');

  const without = await mount(
    <OperatorPage page="system" store={undefined} api={undefined} />,
  );
  const noRoutes = await mount(
    <OperatorPage page="accounts" store={store} api={undefined} />,
  );
  const noSession = await mount(
    <OperatorPage page="accounts" store={undefined} api={API} />,
  );

  expect(without.innerHTML).toBe('');
  expect(noRoutes.innerHTML).toBe('');
  expect(noSession.innerHTML).toBe('');
});

test('the System page opens with its monitor, once its code has come in', async () => {
  const { store } = fakeAccounts('write');

  const host = await mount(
    <OperatorPage
      page="system"
      store={store}
      api={API}
      section="logs"
      onSection={() => undefined}
    />,
  );

  expect(host.querySelector('[data-testid="system-page"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="accounts-page"]')).toBeNull();
  expect(lastDrawn().apiBasePath).toBe('/v1/admin/monitor');
  expect(lastDrawn().section).toBe('logs');
  expect(lastDrawn().canStartJobs).toBe(true);
});

test('the Accounts page opens with the accounts, and says what it is for in the site’s words', async () => {
  const signedOut = fakeAccounts();
  const administrator = fakeAccounts('admin');

  const form = await mount(
    <OperatorPage
      page="accounts"
      store={signedOut.store}
      api={API}
      accountsNote="The chemists who may sign in."
    />,
  );
  const accounts = await mount(
    <OperatorPage page="accounts" store={administrator.store} api={API} />,
  );

  expect(form.querySelector('.accounts-note')?.textContent).toBe(
    'The chemists who may sign in.',
  );
  expect(
    accounts.querySelector('[data-testid="accounts-page"]'),
  ).not.toBeNull();
  expect(accounts.querySelector('[data-testid="system-page"]')).toBeNull();
});

test('the System page’s own note and gate reach the page, and not the Accounts page’s', async () => {
  const signedOut = fakeAccounts();

  const host = await mount(
    <OperatorPage
      page="system"
      store={signedOut.store}
      api={API}
      note="The health of this site."
      accountsNote="Not this one."
    />,
  );

  expect(host.querySelector('.accounts-note')?.textContent).toBe(
    'The health of this site.',
  );
});
