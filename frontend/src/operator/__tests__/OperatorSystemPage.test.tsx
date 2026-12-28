// @vitest-environment jsdom
import { SignInGate } from 'service-accounts-frontend';
import { expect, test, vi } from 'vitest';

import { OperatorSystemPage } from '../OperatorSystemPage.tsx';

import { click, mount, type } from './dom.ts';
import { drawn, lastDrawn } from './drawn.ts';
import { API, PASSWORD, fakeAccounts } from './fakeAccounts.ts';

vi.mock('../../page/ServiceMonitor.tsx', () => import('./monitorStub.tsx'));

test('nobody signed in is asked to, and told what signing in gives access to', async () => {
  const { store } = fakeAccounts();
  const before = drawn.length;

  const host = await mount(<OperatorSystemPage store={store} api={API} />);

  expect(host.querySelector('[data-testid="sign-in"]')).not.toBeNull();
  expect(host.querySelector('.accounts-note')?.textContent).toBe(
    'The health of the server, its logs, its requests and who may send them.',
  );
  expect(host.querySelector('[data-testid="system-page"]')).toBeNull();
  expect(drawn).toHaveLength(before);
});

test('the site says what signing in gives access to in its own words', async () => {
  const { store } = fakeAccounts();

  const host = await mount(
    <OperatorSystemPage
      store={store}
      api={API}
      note="The imports, the statistics and the logs of chembio."
    />,
  );

  expect(host.querySelector('.accounts-note')?.textContent).toBe(
    'The imports, the statistics and the logs of chembio.',
  );
});

test('signing in opens the monitor over the operator’s routes, with the session’s own fetch', async () => {
  const { store } = fakeAccounts();
  const host = await mount(<OperatorSystemPage store={store} api={API} />);

  await type(host.querySelector('input[name="username"]'), 'max');
  await type(host.querySelector('input[name="password"]'), PASSWORD);
  await click(
    host.querySelector('[data-testid="sign-in"] button[type="submit"]'),
  );

  expect(host.querySelector('[data-testid="system-page"]')).not.toBeNull();
  expect(lastDrawn().apiBasePath).toBe('/v1/admin/monitor');
  expect(lastDrawn().fetcher).toBe(store.fetch);
});

test('a site mounted under a path reaches the monitor under it', async () => {
  const { store } = fakeAccounts('read');

  await mount(<OperatorSystemPage store={store} api="/surge/v1/admin" />);

  expect(lastDrawn().apiBasePath).toBe('/surge/v1/admin/monitor');
});

test('an account that only reads is shown no button that changes something', async () => {
  const { store } = fakeAccounts('read');

  await mount(<OperatorSystemPage store={store} api={API} />);

  expect(lastDrawn().canStartJobs).toBe(false);
  expect(lastDrawn().canManageAccess).toBe(false);
});

test('an account that writes, and one that administers, are shown the Run now buttons and the rule controls', async () => {
  const writer = fakeAccounts('write');
  const administrator = fakeAccounts('admin');

  await mount(<OperatorSystemPage store={writer.store} api={API} />);
  const written = lastDrawn();
  await mount(<OperatorSystemPage store={administrator.store} api={API} />);
  const administered = lastDrawn();

  expect([written.canStartJobs, written.canManageAccess]).toStrictEqual([
    true,
    true,
  ]);
  expect([
    administered.canStartJobs,
    administered.canManageAccess,
  ]).toStrictEqual([true, true]);
});

test('a page behind a gate of the site draws no form, and the monitor still reads the role', async () => {
  const { store } = fakeAccounts('write');

  const host = await mount(
    <SignInGate store={store}>
      <OperatorSystemPage store={store} api={API} gate={false} />
    </SignInGate>,
  );

  expect(host.querySelector('[data-testid="sign-in"]')).toBeNull();
  expect(host.querySelector('[data-testid="system-page"]')).not.toBeNull();
  expect(lastDrawn().canStartJobs).toBe(true);
});

test('a page left with no gate at all asks nobody to sign in, and offers nothing that changes', async () => {
  const { store } = fakeAccounts('write');

  const host = await mount(
    <OperatorSystemPage store={store} api={API} gate={false} />,
  );

  expect(host.querySelector('[data-testid="sign-in"]')).toBeNull();
  expect(host.querySelector('[data-testid="system-page"]')).not.toBeNull();
  expect(lastDrawn().canStartJobs).toBe(false);
});

test('the address and the host’s own tabs reach the monitor', async () => {
  const { store } = fakeAccounts('read');
  const onSection = vi.fn();

  await mount(
    <OperatorSystemPage
      store={store}
      api={API}
      section="history"
      onSection={onSection}
      hostSections={[{ id: 'history', title: 'History', content: null }]}
      sections={['overview', 'logs']}
    />,
  );
  lastDrawn().onSectionChange?.('overview');
  lastDrawn().onSectionChange?.('history');

  expect(lastDrawn().section).toBe('history');
  expect(lastDrawn().sections).toStrictEqual(['overview', 'logs']);
  expect(onSection.mock.calls).toStrictEqual([[null], ['history']]);
});
