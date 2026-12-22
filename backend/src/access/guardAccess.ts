import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { StoreSource } from '../plugin.ts';
import { requestState } from '../requests/requestState.ts';
import { deferredWrite } from '../store/deferredWrite.ts';
import { storeOpener } from '../store/storeOpener.ts';
import type { AccessDecision, AccessRuleInput } from '../types.ts';

import type { UsageClaim, UsageOutcome } from './AccessUsage.ts';
import { DEFAULT_REFUSAL_MESSAGE } from './accessStatements.ts';
import { hashToken, presentedToken } from './accessToken.ts';
import { callerOf } from './callerOf.ts';
import type { DependentRoutes } from './dependentRoutes.ts';
import { checkDependentRoutes } from './dependentRoutes.ts';
import type { GuardedParts } from './guardedParts.ts';
import { partReader, routesToGuard } from './guardedParts.ts';
import { scheduleLookups } from './hostLookups.ts';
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
   * The parts of the routes, such as their algorithms, for the rules to name
   * and the requests to keep.
   * @default undefined — a route is judged as a whole
   */
  parts?: GuardedParts;
  /**
   * The routes answered from others: `{ '/v1/report': [{ route: '/v1/items' }] }`.
   *
   * - The rules do not name them. A request is judged on every place its route
   *   uses, and refused when one of them refuses it.
   * - It counts once on each of them, or on none when a limit is reached.
   * - It is kept under its own route.
   * @default {} — each route is judged by itself
   */
  dependsOn?: DependentRoutes;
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
 * Judge every request of a scope by the access rules of the monitor store,
 * before it is answered.
 *
 * - A token, sent as `Authorization: Bearer <token>`, is judged by its own
 *   rule; any other request by the rule naming its address, else by the one
 *   of everyone. That rule decides alone, and refuses what it does not allow.
 * - A blocked address is answered 403, a token refused 401, and a caller past
 *   a limit 429 with `retry-after`.
 * - A caller held to limits is told what is left, in `x-ratelimit-limit`,
 *   `x-ratelimit-remaining` and `x-ratelimit-reset`.
 * - Each request remembers its rule and what became of it, for
 *   `recordRequests`.
 * - The routes are declared to the store as the server starts, so the
 *   operator sets the limits of each, and of each of its parts.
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
  const { match, exempt, parts, dependsOn = {}, initialRules = [] } = options;
  const { refusalMessage = DEFAULT_REFUSAL_MESSAGE } = options;
  const store = storeOpener(options.store);
  const routes = new Set<string>();
  const partOf = partReader(parts);

  fastify.addHook('onRoute', (route) => {
    routes.add(route.url);
  });

  fastify.addHook('onReady', async () => {
    const dependents = new Set(Object.keys(dependsOn));
    const named = new Set<string>();
    for (const route of routes) if (!dependents.has(route)) named.add(route);
    const guarded = routesToGuard(named, parts);
    checkDependentRoutes(dependsOn, routes, guarded);
    const { access } = await store();
    access.dropRoutes(dependents);
    access.declareRoutes(guarded, parts?.name);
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
      const { url: route } = request.routeOptions;
      state.part = partOf(request);
      const token = presentedToken(request);
      const tokenHash =
        token === undefined ? undefined : await hashToken(token);
      const places = dependsOn[route ?? ''] ?? [
        { route, part: state.part ?? undefined },
      ];
      const decisions: AccessDecision[] = [];
      for (const place of places) {
        const question = { address: request.ip, ...place, tokenHash };
        decisions.push(access.decide(question, state.at));
      }
      const blocked = decisions.find(({ verdict }) => verdict === 'block');
      state.ruleId = (blocked ?? decisions[0])?.rule?.id ?? null;
      if (exempt !== undefined && (await exempt(request))) return;

      const refuse = (refusal: RefusalReply) => {
        state.access = refusal.statusCode === 429 ? 'limited' : 'blocked';
        state.refusal = refusal.body.refusal;
        return reply
          .code(refusal.statusCode)
          .headers(refusal.headers)
          .send(refusal.body);
      };
      const words = () => ({
        ...access.refusalWords(state.at),
        askedRoute: route,
      });
      if (blocked !== undefined) return refuse(blockedReply(blocked, words()));
      const claims = claimsOf(decisions);
      if (claims.length === 0) return;
      const outcome = access.usage.take(claims, state.at);
      if (!outcome.allowed) {
        const { decision } = outcome.claim;
        state.ruleId = decision.rule?.id ?? null;
        const waitMs = outcome.endsAt - state.at;
        return refuse(overLimitReply(decision, outcome.limit, waitMs, words()));
      }
      scheduleFlush();
      reply.headers(limitHeaders(outcome, state.at));
    },
  );
}

/**
 * The limits a request counts against. Two places counted together are one.
 * @param decisions - what the rules say of each place it uses, none refusing it
 * @returns the callers it counts for, each once; none when nothing limits it
 */
function claimsOf(
  decisions: readonly AccessDecision[],
): Array<UsageClaim & { decision: AccessDecision }> {
  const claims = new Map<string, UsageClaim & { decision: AccessDecision }>();
  for (const decision of decisions) {
    const { rule, address, route, namedPart, verdict, limits } = decision;
    if (rule === null || verdict !== 'limit') continue;
    const caller = callerOf(rule, address, route, namedPart);
    claims.set(caller, { caller, limits, decision });
  }
  return [...claims.values()];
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
