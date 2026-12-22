import type { FastifyInstance } from 'fastify';

import type { MonitorStore } from '../store/MonitorStore.ts';

/**
 * How often the host names of the rules are looked up again, in milliseconds.
 */
const LOOKUP_MS = 5 * 60_000;

/**
 * Look up the host names of the rules once the server is ready, then every
 * five minutes while it runs.
 * @param fastify - the scope
 * @param store - opens the store
 */
export function scheduleLookups(
  fastify: FastifyInstance,
  store: () => Promise<MonitorStore>,
): void {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  const refresh = () => {
    running ??= (async () => {
      try {
        const { access } = await store();
        await access.hosts.refresh();
      } catch (error: unknown) {
        fastify.log.warn(
          { err: error },
          'the host names of the access rules were not looked up; the next round tries again',
        );
      }
    })().finally(() => {
      running = undefined;
    });
  };
  fastify.addHook('onReady', async () => {
    refresh();
    timer = setInterval(refresh, LOOKUP_MS).unref();
  });
  fastify.addHook('onClose', async () => {
    clearInterval(timer);
    await running;
  });
}
