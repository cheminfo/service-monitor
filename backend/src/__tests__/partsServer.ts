import type { FastifyRequest } from 'fastify';
import Fastify from 'fastify';
import { onTestFinished } from 'vitest';

import { guardAccess } from '../access/guardAccess.ts';
import type { GuardedPart } from '../access/guardedParts.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

/**
 * The route whose `mode` is a part of it, in the query or in the body.
 */
export const ITEMS = '/items';

const PROPERTIES = { mode: { enum: ['quick', 'full'], default: 'quick' } };

/**
 * Two parts, open as their route is.
 */
export const PARTS = [
  { route: ITEMS, part: 'quick' },
  { route: ITEMS, part: 'full' },
];

/**
 * The same, `full` needing a token.
 */
export const CLOSED = [
  { route: ITEMS, part: 'quick' },
  { route: ITEMS, part: 'full', needsToken: true },
];

/**
 * A server whose `/items` has a part for each `mode`.
 * @param store - the store
 * @param parts - the parts
 * @returns the instance, and the means to ask it
 */
export async function serveParts(
  store: MonitorStore,
  parts: readonly GuardedPart[] = PARTS,
) {
  const fastify = Fastify({ trustProxy: true });
  onTestFinished(() => fastify.close());
  recordRequests(fastify, { store, flushMs: 10 });
  guardAccess(fastify, { store, parts: { name: 'mode', parts, partOf } });
  const schema = { type: 'object', properties: PROPERTIES };
  fastify.get(ITEMS, { schema: { querystring: schema } }, () => ({ ok: true }));
  fastify.post(ITEMS, { schema: { body: schema } }, () => ({ ok: true }));
  await fastify.ready();

  const ask = (
    method: 'GET' | 'POST',
    mode?: string,
    headers: Record<string, string> = {},
  ) =>
    fastify.inject({
      method,
      url: ITEMS,
      headers: { 'x-forwarded-for': '203.0.113.5', ...headers },
      [method === 'GET' ? 'query' : 'payload']: mode ? { mode } : {},
    });
  return { fastify, ask };
}

function partOf(request: FastifyRequest): string | undefined {
  const asked = request.method === 'GET' ? request.query : request.body;
  return (asked as { mode?: string }).mode;
}
