import type { StoreSource } from '../plugin.ts';

import type { MonitorStore } from './MonitorStore.ts';

/**
 * What opens the store, from what a host hands over.
 * @param source - the store, a promise of it, or what opens it
 * @returns a function opening it, called at every use
 */
export function storeOpener(source: StoreSource): () => Promise<MonitorStore> {
  return () =>
    Promise.resolve(typeof source === 'function' ? source() : source);
}
