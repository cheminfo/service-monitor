import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { StoreSource } from '../plugin.ts';
import { requestState } from '../requests/requestState.ts';
import { storeOpener } from '../store/storeOpener.ts';
import type { AccessDecision } from '../types.ts';

import { spellLimit } from './decision.ts';

/**
 * How `guardAccess` judges the requests of a scope.
 */
export interface AccessGuardOptions {
  /**
   * The store holding the rules.
   */
  store: StoreSource;
  /**
   * Whether a request is judged.
   * @default every request of the scope
   */
  match?: (request: FastifyRequest) => boolean;
  /**
   * Whether a request is served whatever the rules say: an operator signed
   * in, the service calling itself. It is still counted for its range.
   * @default undefined — none is
   */
  exempt?: (request: FastifyRequest) => boolean | Promise<boolean>;
}

const decisions = new WeakMap<FastifyRequest, AccessDecision>();

/**
 * Judge every request of a scope by the address rules of the monitor store,
 * before it is answered.
 *
 * - A blocked address is answered 403, with the reason.
 * - A limited one is answered 429 once past its limit, with `retry-after`.
 * - Each request remembers its range and what became of it, for
 *   `recordRequests`.
 *
 * Call it in the scope of the routes it guards, before they are registered.
 * @param fastify - the scope
 * @param options - the store, and the requests judged
 */
export async function guardAccess(
  fastify: FastifyInstance,
  options: AccessGuardOptions,
): Promise<void> {
  const { match, exempt } = options;
  const store = storeOpener(options.store);
  await fastify.register(rateLimit, { global: false });
  const overLimit = fastify.createRateLimit({
    keyGenerator: (request) => limitKey(decisions.get(request)),
    max: (request) => decisions.get(request)?.limit?.requests ?? 1,
    timeWindow: (request) => decisions.get(request)?.limit?.windowMs ?? 1000,
  });

  fastify.addHook(
    'onRequest',
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (match !== undefined && !match(request)) return;
      const state = requestState(request);
      const opened = await store();
      const decision = opened.access.decide(request.ip, state.at);
      state.rangeId = decision.range?.id ?? null;
      if (exempt !== undefined && (await exempt(request))) return;

      if (decision.verdict === 'block') {
        state.access = 'blocked';
        return reply.code(403).send({
          statusCode: 403,
          error: 'Forbidden',
          message: `Requests from ${decision.address} are refused: ${decision.reason} Ask the operator of this service for access.`,
        });
      }
      if (decision.verdict !== 'limit' || decision.limit === null) return;
      decisions.set(request, decision);
      const outcome = await overLimit(request);
      if (outcome.isAllowed || !outcome.isExceeded) return;
      state.access = 'limited';
      const seconds = outcome.ttlInSeconds;
      return reply
        .code(429)
        .header('retry-after', String(seconds))
        .send({
          statusCode: 429,
          error: 'Too Many Requests',
          message: `${decision.address} sent more than ${spellLimit(decision.limit)}, so this request was not answered. Try again in ${seconds} s.`,
        });
    },
  );
}

/**
 * Whose requests a limit counts together, and under which limit: a changed
 * limit starts counting afresh.
 * @param decision - the decision of the request
 * @returns the key
 */
function limitKey(decision: AccessDecision | undefined): string {
  if (decision?.limit === undefined || decision.limit === null) return '';
  const { requests, windowMs, scope } = decision.limit;
  const who =
    scope === 'range' && decision.range !== null
      ? `range:${decision.range.id}`
      : `address:${decision.address}`;
  return `${who}:${requests}/${windowMs}`;
}
