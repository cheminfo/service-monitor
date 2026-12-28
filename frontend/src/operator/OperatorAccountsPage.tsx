import type { ReactNode } from 'react';
import { useChromeT } from 'react-cheminfo/ui';
import type { AccountSessionStore } from 'service-accounts-frontend';
import { AccountsPage, SignInGate } from 'service-accounts-frontend';

import { OPERATOR_WORDS } from './words.ts';

/** What the Accounts page of a site needs. */
export interface OperatorAccountsPageProps {
  /** The site's session. */
  store: AccountSessionStore;
  /**
   * What the sign-in form says signing in gives access to.
   * @default the chrome's words for the Accounts page, in the language of the page
   */
  note?: ReactNode;
}

/**
 * The Accounts page of a site behind its sign-in: the form until an
 * administrator is signed in, then the accounts that sign in to the site.
 * @param props - See {@link OperatorAccountsPageProps}.
 * @returns The page.
 */
export function OperatorAccountsPage(props: OperatorAccountsPageProps) {
  const { store, note } = props;
  const t = useChromeT();

  return (
    <SignInGate
      store={store}
      role="admin"
      note={note ?? t.or('operator.accountsNote', OPERATOR_WORDS.accountsNote)}
    >
      <AccountsPage store={store} />
    </SignInGate>
  );
}
