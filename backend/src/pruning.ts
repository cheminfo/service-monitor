import type { FastifyInstance } from 'fastify';

import type { RequestRetention } from './requests/requestRetention.ts';
import type { MonitorStore } from './store/MonitorStore.ts';
import type { LogRetention } from './store/retention.ts';

/**
 * How long after the server is ready the lines are first pruned: past the
 * start, and before a server restarted more often than hourly never does.
 */
const FIRST_PRUNE_DELAY_MS = 60_000;

/**
 * Delete the lines, the requests and the usage past their retention once an
 * hour while the server runs, the first time a minute after it is ready. A pass still
 * running when the next is due is not doubled, and closing the server waits
 * for it.
 * @param fastify - the instance
 * @param store - opens the store
 * @param intervalMs - how often; 0 never
 * @param retention - how long the lines are kept
 * @param requestRetention - how long the requests are kept
 */
export function schedulePruning(
  fastify: FastifyInstance,
  store: () => Promise<MonitorStore>,
  intervalMs: number,
  retention: LogRetention | undefined,
  requestRetention?: RequestRetention,
): void {
  if (!(intervalMs > 0)) return;
  let first: NodeJS.Timeout | undefined;
  let every: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  const prune = () => {
    running ??= (async () => {
      try {
        const opened = await store();
        const deleted = await opened.prune(Date.now(), retention);
        if (deleted > 0) {
          fastify.log.info(`${deleted} log lines past their retention deleted`);
        }
        const requests = await opened.requests.prune(
          Date.now(),
          requestRetention,
        );
        opened.access.usage.prune(Date.now());
        if (requests > 0) {
          fastify.log.info(`${requests} requests past their retention deleted`);
        }
      } catch (error: unknown) {
        fastify.log.warn(
          { err: error },
          'the log lines and requests were not pruned; the next round tries again',
        );
      }
    })().finally(() => {
      running = undefined;
    });
  };

  fastify.addHook('onReady', async () => {
    first = setTimeout(
      () => {
        prune();
        every = setInterval(prune, intervalMs).unref();
      },
      Math.min(FIRST_PRUNE_DELAY_MS, intervalMs),
    ).unref();
  });
  fastify.addHook('onClose', async () => {
    clearTimeout(first);
    clearInterval(every);
    await running;
  });
}
