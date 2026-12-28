import type { NavItem } from 'react-cheminfo/ui';
import { useChromeT } from 'react-cheminfo/ui';
import type { AccountSessionStore } from 'service-accounts-frontend';
import { AccountMenu } from 'service-accounts-frontend';

import type { OperatorPageId } from './pages.ts';
import { OPERATOR_PAGE_IDS } from './pages.ts';
import { OPERATOR_WORDS } from './words.ts';

/** What the account menu of a site with an operator needs. */
export interface OperatorAccountMenuProps {
  /**
   * The site's session; undefined on a site whose server has no operator,
   * where nothing is drawn.
   */
  store: AccountSessionStore | undefined;
  /**
   * The address of a page, from the site's own root, under its mount path:
   * `withBase('/system')`. The entry stays a link, so a middle click opens a
   * tab of its own.
   */
  href: (page: OperatorPageId) => string;
  /** Opens a page in the app, when the plain click is taken over. */
  onOpen: (page: OperatorPageId) => void;
  /**
   * The pages the menu lists. A site that already has System among the pages of
   * its bar names only `accounts`.
   * @default OPERATOR_PAGE_IDS — System, then Accounts
   */
  pages?: readonly OperatorPageId[];
  /**
   * Called once signed out, to leave a page that needs an account.
   * @default undefined
   */
  onSignedOut?: () => void;
}

/**
 * The account's menu in the bar, with the operator's pages: System for every
 * account, Accounts for an administrator, and Sign out. Nobody signed in, or no
 * operator, it draws nothing.
 * @param props - See {@link OperatorAccountMenuProps}.
 * @returns The menu.
 */
export function OperatorAccountMenu(props: OperatorAccountMenuProps) {
  const { store, href, onOpen, pages = OPERATOR_PAGE_IDS, onSignedOut } = props;
  const t = useChromeT();
  if (store === undefined) return null;

  function entry(
    page: OperatorPageId,
    icon: NavItem['icon'],
    label: string,
  ): NavItem {
    return {
      id: page,
      label,
      icon,
      href: href(page),
      onSelect: () => {
        onOpen(page);
      },
    };
  }

  const items: NavItem[] = [];
  if (pages.includes('system')) {
    items.push(
      entry('system', 'pulse', t.or('operator.system', OPERATOR_WORDS.system)),
    );
  }
  const adminItems: NavItem[] = [];
  if (pages.includes('accounts')) {
    adminItems.push(entry('accounts', 'people', t('account.accounts')));
  }

  return (
    <AccountMenu
      store={store}
      items={items}
      adminItems={adminItems}
      onSignedOut={onSignedOut}
    />
  );
}
