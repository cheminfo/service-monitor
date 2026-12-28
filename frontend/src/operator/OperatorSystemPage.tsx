import type { ReactNode } from 'react';
import { useChromeT } from 'react-cheminfo/ui';
import type { AccountSessionStore } from 'service-accounts-frontend';
import {
  SignInGate,
  roleAllows,
  useAccountSession,
} from 'service-accounts-frontend';

import '../../styles/monitor.css';

import type { OperatorMonitorProps } from './OperatorMonitor.tsx';
import { OperatorMonitor } from './OperatorMonitor.tsx';

/** What signing in gives access to, until the chrome's catalogs say it. */
const SYSTEM_NOTE =
  'The health of the server, its logs, its requests and who may send them.';

/**
 * What the System page of a site needs: the monitor's own props, the site's
 * session and where its operator is.
 */
export interface OperatorSystemPageProps<
  HostId extends string = never,
> extends Omit<
  OperatorMonitorProps<HostId>,
  'apiBasePath' | 'fetcher' | 'mayWrite'
> {
  /** The site's session, which the gate asks and the monitor's requests carry. */
  store: AccountSessionStore;
  /**
   * Where the operator's routes are, from the page's own root, under the
   * site's mount path: `withBase('/v1/admin')`. The monitor's are at `/monitor`
   * under it.
   */
  api: string;
  /**
   * What the sign-in form says signing in gives access to.
   * @default the chrome's words for the System page, in the language of the page
   */
  note?: ReactNode;
  /**
   * Whether the page asks for a sign-in itself. A site that gates several pages
   * with one gate passes `false`.
   * @default true
   */
  gate?: boolean;
}

/**
 * The System page of a site behind its sign-in: the form until the account is
 * signed in, then the monitor over the operator's `/monitor` routes. An account
 * that writes sees the buttons that change something; one that only reads does
 * not.
 * @param props - See {@link OperatorSystemPageProps}.
 * @returns The page.
 */
export function OperatorSystemPage<HostId extends string = never>(
  props: OperatorSystemPageProps<HostId>,
) {
  const { store, note, gate = true, ...monitor } = props;
  const t = useChromeT();
  const page = <SessionMonitor<HostId> store={store} {...monitor} />;

  if (!gate) return page;
  return (
    <SignInGate
      store={store}
      note={note ?? t.or('operator.systemNote', SYSTEM_NOTE)}
    >
      {page}
    </SignInGate>
  );
}

/**
 * The monitor, told by the account's role what it may change.
 * @param props - The session, where the operator is, and the monitor's props.
 * @returns The monitor.
 */
function SessionMonitor<HostId extends string>(
  props: Omit<OperatorSystemPageProps<HostId>, 'note' | 'gate'>,
) {
  const { store, api, ...monitor } = props;
  const mayWrite = roleAllows(useAccountSession(store).session?.role, 'write');

  return (
    <OperatorMonitor<HostId>
      {...monitor}
      apiBasePath={`${api}/monitor`}
      fetcher={store.fetch}
      mayWrite={mayWrite}
    />
  );
}
