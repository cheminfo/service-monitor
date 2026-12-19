import type { FastifyInstance } from 'fastify';

/**
 * A write put off, so many requests are written together.
 * @param fastify - the scope: a write still due when it closes is made then
 * @param write - writes what waits; handles its own failure
 * @param delayMs - how long it is put off, in milliseconds
 * @returns a function asking for the write, once until it is made
 */
export function deferredWrite(
  fastify: FastifyInstance,
  write: () => Promise<void>,
  delayMs: number,
): () => void {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  fastify.addHook('onClose', async () => {
    const isDue = timer !== undefined;
    clearTimeout(timer);
    await running;
    if (isDue) await write();
  });

  return () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      running = write().finally(() => {
        running = undefined;
      });
    }, delayMs).unref();
  };
}
