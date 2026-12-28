// @vitest-environment jsdom
import { expect, test } from 'vitest';

import { AccountMenu } from '../AccountMenu.tsx';
import { aboutSignIn } from '../aboutSignIn.ts';
import type { AccountSessionStore } from '../accountSession.ts';
import { createAccountSession } from '../accountSession.ts';
import { createAccountsClient } from '../accountsClient.ts';
import { useAccountSession } from '../useAccountSession.ts';

import { mount } from './dom.ts';
import { API, fakeServer } from './fakeServer.ts';

/**
 * What a page reads of the session, and whether its About invites to sign in.
 * @param props - The props.
 * @param props.store - The site's session, or none.
 * @returns The state and the invitation, as text.
 */
function Reading(props: { store: AccountSessionStore | undefined }) {
  const state = useAccountSession(props.store);
  const invitation = aboutSignIn(state, { href: '/system' });
  return (
    <>
      <p data-testid="state">{JSON.stringify(state)}</p>
      <p data-testid="invitation">{invitation?.href ?? 'none'}</p>
    </>
  );
}

test('a site whose server has no operator knows nobody and invites nobody', async () => {
  const host = await mount(<Reading store={undefined} />);

  expect(host.querySelector('[data-testid="state"]')?.textContent).toBe(
    '{"session":null,"notice":null}',
  );
  expect(host.querySelector('[data-testid="invitation"]')?.textContent).toBe(
    'none',
  );
});

test('a site with an operator invites a browser nobody is signed in on', async () => {
  const server = fakeServer();
  const store = createAccountSession(createAccountsClient(API, server.fetcher));
  await store.load();

  const host = await mount(<Reading store={store} />);

  expect(host.querySelector('[data-testid="invitation"]')?.textContent).toBe(
    '/system',
  );
});

test('with no session at all the account menu draws nothing', async () => {
  const host = await mount(
    <AccountMenu
      store={undefined}
      items={[{ id: 'system', label: 'System', href: '/system' }]}
    />,
  );

  expect(host.innerHTML).toBe('');
});
