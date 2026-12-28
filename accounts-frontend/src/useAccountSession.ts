import { useSyncExternalStore } from 'react';

import type {
  AccountSessionState,
  AccountSessionStore,
} from './accountSession.ts';

/** What a page knows of a site whose server has no operator to sign in. */
const NOBODY_KNOWN: AccountSessionState = { session: null, notice: null };

function stopListening(): void {
  // There is nothing to stop.
}

function listenToNothing(): () => void {
  return stopListening;
}

function readNothing(): AccountSessionState {
  return NOBODY_KNOWN;
}

/**
 * Where this browser stands, re-rendering whenever it changes.
 * @param store - the site's session; undefined on a site whose server has no
 *   operator, which then knows nothing of who is signed in
 * @returns the state
 */
export function useAccountSession(
  store: AccountSessionStore | undefined,
): AccountSessionState {
  return useSyncExternalStore(
    store?.subscribe ?? listenToNothing,
    store?.get ?? readNothing,
    store?.get ?? readNothing,
  );
}
