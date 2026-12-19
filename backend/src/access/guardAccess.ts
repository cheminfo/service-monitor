import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { StoreSource } from '../plugin.ts';
import { requestState } from '../requests/requestState.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import { deferredWrite } from '../store/deferredWrite.ts';
import { storeOpener } from '../store/storeOpener.ts';
import type { AccessRuleInput } from '../types.ts';

import type { UsageOutcome } from './AccessUsage.ts';
import { DEFAULT_REFUSAL_MESSAGE } from './accessStatements.ts';
import { hashToken, presentedToken } from './accessToken.ts';
import { callerOf } from './callerOf.ts';
import type { GuardedParts } from './guardedParts.ts';
import type { RefusalReply } from './refusalReply.ts';
import { blockedReply, overLimitReply } from './refusalReply.ts';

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
   * in, the service calling itself. It is still counted for its rule.
   * @default undefined — none is
   */
  exempt?: (request: FastifyRequest) => boolean | Promise<boolean>;
  /**
   * The parts of the routes judged, limited and recorded apart from them. A
   * rule on a route says nothing of its parts.
   * @default undefined — a route is judged as a whole
   */
  parts?: GuardedParts;
  /**
   * What a refused client is told after the reason, such as where to ask for
   * more access, until the operator writes another text.
   * @default 'To use this service more, ask its operator.'
   */
  refusalMessage?: string;
  /**
   * The rules the service starts with, for everyone or for addresses. They
   * are written once, and never over the rules of an operator, who then
   * changes them as any other.
   * @default [] — everyone is served without limit
   */
  initialRules?: readonly AccessRuleInput[];
}

/**
 * How long the usage of the limits waits to be written, in milliseconds.
 */
const FLUSH_MS = 1000;

/**
 * How often the host names of the rules are looked up again, in milliseconds.
 */
const LOOKUP_MS = 5 * 60_000;

/**
 * Judge every request of a scope by the access rules of the monitor store,
 * before it is answered.
 *
 * - A token, sent as `Authorization: Bearer <token>`, is judged by its own
 *   rule; any other request by its address, then by everyone's rule.
 * - A blocked address is answered 403, a token refused 401, and a caller past
 *   a limit 429 with `retry-after`.
 * - A caller held to limits is told what is left, in `x-ratelimit-limit`,
 *   `x-ratelimit-remaining` and `x-ratelimit-reset`.
 * - Each request remembers its rule and what became of it, for
 *   `recordRequests`.
 * - The routes are declared to the store as the server starts, so the
 *   operator sets the limits of each.
 * - With `parts`, a request is judged once its parameters are validated, so a
 *   wrong one is answered 400 whoever sends it, and is not counted.
 * - The host names of the rules are looked up every five minutes.
 *
 * Call it in the scope of the routes it guards, before they are registered.
 * @param fastify - the scope
 * @param options - the store, and the requests judged
 */
export function guardAccess(
  fastify: FastifyInstance,
  options: AccessGuardOptions,
): void {
  const { match, exempt, parts, initialRules = [] } = options;
  const { refusalMessage = DEFAULT_REFUSAL_MESSAGE } = options;
  const store = storeOpener(options.store);
  const routes = new Set<string>(parts?.names);
  const tokenRoutes = new Set<string>(parts?.needsToken ? parts.names : []);

  fastify.addHook('onRoute', (route) => {
    routes.add(route.url);
  });

  fastify.addHook('onReady', async () => {
    const { access } = await store();
    access.declareRoutes(routes, tokenRoutes);
    access.declareRefusalMessage(refusalMessage);
    access.rules.seed(initialRules, Date.now());
  });

  scheduleLookups(fastify, store);

  const scheduleFlush = deferredWrite(
    fastify,
    async () => {
      try {
        const { access } = await store();
        access.usage.flush(Date.now());
      } catch (error: unknown) {
        fastify.log.warn(
          { err: error },
          'the usage of the limits was not written; the next request tries again',
        );
      }
    },
    FLUSH_MS,
  );

  fastify.addHook(
    // only there are the query and the body read and validated
    parts === undefined ? 'onRequest' : 'preHandler',
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (match !== undefined && !match(request)) return;
      const state = requestState(request);
      const { access } = await store();
      const route = parts?.partOf(request) ?? request.routeOptions.url;
      state.route = route ?? null;
      const token = presentedToken(request);
      const decision = access.decide(
        {
          address: request.ip,
          route,
          tokenHash: token === undefined ? undefined : await hashToken(token),
        },
        state.at,
      );
      const { address, rule, verdict, limits } = decision;
      state.ruleId = rule?.id ?? null;
      if (exempt !== undefined && (await exempt(request))) return;

      const refuse = (refusal: RefusalReply) => {
        state.access = refusal.statusCode === 429 ? 'limited' : 'blocked';
        state.refusal = refusal.body.refusal;
        return reply
          .code(refusal.statusCode)
          .headers(refusal.headers)
          .send(refusal.body);
      };
      const text = () => access.refusalMessage(state.at);
      if (rule === null || verdict === 'block') {
        const needsToken = route !== undefined && tokenRoutes.has(route);
        return refuse(blockedReply(decision, text(), needsToken));
      }
      if (verdict === 'allow') return;
      const caller = callerOf(rule, address, route ?? null);
      const outcome = access.usage.take(caller, limits, state.at);
      if (!outcome.allowed) {
        const waitMs = outcome.endsAt - state.at;
        return refuse(overLimitReply(decision, outcome.limit, waitMs, text()));
      }
      scheduleFlush();
      reply.headers(limitHeaders(outcome, state.at));
    },
  );
}

/**
 * Look up the host names of the rules once the server is ready, then every
 * five minutes while it runs.
 * @param fastify - the scope
 * @param store - opens the store
 */
function scheduleLookups(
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

/**
 * What a caller is told of the limit closest to its end.
 * @param outcome - the request, served
 * @param now - the current instant, in unix milliseconds
 * @returns the headers
 */
function limitHeaders(
  outcome: UsageOutcome & { allowed: true },
  now: number,
): Record<string, string> {
  return {
    'x-ratelimit-limit': String(outcome.limit.requests),
    'x-ratelimit-remaining': String(outcome.remaining),
    'x-ratelimit-reset': String(Math.ceil((outcome.endsAt - now) / 1000)),
  };
}
