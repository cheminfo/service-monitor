import { Spinner } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { Suspense, lazy } from 'react';
import type { AccountSessionStore } from 'service-accounts-frontend';

import type { OperatorSystemPageProps } from './OperatorSystemPage.tsx';
import type { OperatorPageId } from './pages.ts';

/** What the operator's page of a site needs. */
export interface OperatorPageProps extends Omit<
  OperatorSystemPageProps<string>,
  'store' | 'api'
> {
  /** The page the address names. */
  page: OperatorPageId;
  /**
   * The site's session; undefined on a site whose server has no operator, where
   * nothing is drawn.
   */
  store: AccountSessionStore | undefined;
  /**
   * Where the operator's routes are, from the page's own root, under the
   * site's mount path: `withBase('/v1/admin')`. Undefined where `store` is.
   */
  api: string | undefined;
  /**
   * What the sign-in form of the Accounts page says signing in gives access to.
   * @default the chrome's words for the Accounts page, in the language of the page
   */
  accountsNote?: ReactNode;
}

const SystemPage = lazy(async () => {
  const [{ OperatorSystemPage }] = await Promise.all([
    import('./OperatorSystemPage.tsx'),
    import('../../styles/monitor.css'),
  ]);
  return { default: OperatorSystemPage<string> };
});

const AccountsPage = lazy(async () => {
  const { OperatorAccountsPage } = await import('./OperatorAccountsPage.tsx');
  return { default: OperatorAccountsPage };
});

/**
 * The System or the Accounts page of a site, which only its server has: the
 * code of the one that opens is downloaded when it does, with the monitor's
 * styles for the System page, and a site without an operator draws nothing.
 * @param props - See {@link OperatorPageProps}.
 * @returns The page, a spinner while it arrives, or nothing.
 */
export function OperatorPage(props: OperatorPageProps) {
  const { page, store, api, accountsNote, ...system } = props;

  if (store === undefined || api === undefined) return null;
  return (
    <Suspense fallback={<Spinner size={32} />}>
      {page === 'system' ? (
        <SystemPage store={store} api={api} {...system} />
      ) : (
        <AccountsPage store={store} note={accountsNote} />
      )}
    </Suspense>
  );
}
