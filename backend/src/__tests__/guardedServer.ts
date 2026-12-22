import { tmpdir } from 'node:os';

import Fastify from 'fastify';
import { onTestFinished } from 'vitest';

import { checkRule, checkToken } from '../access/accessInput.ts';
import { createToken } from '../access/accessToken.ts';
import type { AccessGuardOptions } from '../access/guardAccess.ts';
import { guardAccess } from '../access/guardAccess.ts';
import type { GuardedParts } from '../access/guardedParts.ts';
import { serviceMonitorPlugin } from '../plugin.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import { annotateRequest } from '../requests/requestState.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type {
  AccessPolicy,
  AccessRule,
  AccessRuleInput,
  AccessTokenInput,
  RateLimit,
  RouteRuleInput,
} from '../types.ts';

/**
 * The part of `/api/items/:id` that needs a token: its `mode` is `full` when
 * the query says `full=1`.
 */
export const FULL: GuardedParts = {
  name: 'mode',
  parts: [{ route: '/api/items/:id', part: 'full', needsToken: true }],
  partOf: (request) =>
    (request.query as { full?: string }).full === '1' ? 'full' : undefined,
};

/**
 * A ready instance whose `/api` routes are guarded and recorded, beside the
 * monitor's routes; closed when the calling test finishes.
 * @param store - the store
 * @param options - how the guard differs
 * @returns the instance
 */
export async function serve(
  store: MonitorStore,
  options: Partial<AccessGuardOptions> = {},
) {
  const fastify = Fastify({ trustProxy: true });
  onTestFinished(() => fastify.close());
  await fastify.register(serviceMonitorPlugin, {
    prefix: '/v1/monitor',
    store,
    dataDirectory: tmpdir(),
    accessChanger: () => 'alice',
  });
  await fastify.register(
    async (scope) => {
      recordRequests(scope, { store, flushMs: 10 });
      guardAccess(scope, {
        store,
        exempt: (request) => request.headers['x-operator'] === 'yes',
        ...options,
      });
      scope.get('/items/:id', async (request) => {
        annotateRequest(request, { source: 'cache' });
        annotateRequest(request, { detail: { took: 3 } });
        return { ok: true };
      });
      scope.get('/heavy', async () => ({ ok: true }));
    },
    { prefix: '/api' },
  );
  await fastify.ready();
  return fastify;
}

/**
 * What a rule allows on every route.
 * @param allowed - the policy, or the limits
 * @returns it, as an operator writes it
 */
export function everywhere(
  allowed: AccessPolicy | RateLimit[],
): RouteRuleInput[] {
  return [on(null, allowed)];
}

/**
 * What a rule allows on one route.
 * @param route - the route as declared; null for every other one
 * @param allowed - the policy, or the limits
 * @param part - the part of the route; null for every other one
 * @returns it, as an operator writes it
 */
export function on(
  route: string | null,
  allowed: AccessPolicy | RateLimit[],
  part: string | null = null,
): RouteRuleInput {
  return typeof allowed === 'string'
    ? { route, part, policy: allowed }
    : { route, part, policy: 'limit', limits: allowed };
}

/**
 * Write a rule of addresses to a store.
 * @param store - the store
 * @param label - who they belong to
 * @param addresses - the ranges and host names
 * @param allowed - what they may do: on every route, or route by route
 * @param rest - the rest of the rule, as an operator writes it
 * @returns it
 */
export function addRule(
  store: MonitorStore,
  label: string,
  addresses: string[],
  allowed: AccessPolicy | RouteRuleInput[],
  rest: Partial<AccessRuleInput> = {},
) {
  const routes = typeof allowed === 'string' ? everywhere(allowed) : allowed;
  const input = {
    kind: 'addresses',
    label,
    addresses,
    routes,
    ...rest,
  } as const;
  return written(store.access.rules.add(checked(input), null, Date.now()));
}

/**
 * Change the rule of everyone.
 * @param store - the store
 * @param routes - what everyone may do, route by route
 * @returns it
 */
export function ruleEveryone(store: MonitorStore, routes: RouteRuleInput[]) {
  const everyone = store.access.rules.list()[0];
  const input = { kind: 'everyone', routes } as const;
  return written(
    store.access.rules.change(
      everyone?.id ?? 0,
      checked(input),
      null,
      Date.now(),
    ),
  );
}

/**
 * Write a new token for a line of a rule. The line must be declared already:
 * serve first.
 * @param store - the store
 * @param label - whose token it is
 * @param parent - its rule
 * @param rest - its line, `/api/items/:id` with `full` unless said, and its end
 * @returns the token itself, and its rule
 */
export async function addToken(
  store: MonitorStore,
  label: string,
  parent: Pick<AccessRule, 'id'>,
  rest: Partial<AccessTokenInput> = {},
) {
  const input = { label, route: '/api/items/:id', part: 'full', ...rest };
  const now = Date.now();
  const rules = store.access.readAgain(now);
  const secret = await createToken();
  const rule = store.access.rules.addToken(
    parent.id,
    written(checkToken(input)),
    (route, part) => rules.needsToken(route, part),
    { changedBy: null, now, secret },
  );
  return { token: secret.token, rule: written(rule) };
}

/**
 * A rule checked, which the test wrote right.
 * @param input - the rule, as an operator writes it
 * @returns it, ready to be written
 */
export function checked(input: AccessRuleInput) {
  return written(checkRule(input));
}

function written<T>(result: T | string | undefined): T {
  if (result === undefined) throw new Error('no such rule');
  if (typeof result === 'string') throw new Error(result);
  return result;
}

/**
 * A request to the guarded routes.
 * @param address - the client's address
 * @param headers - its other headers
 * @param url - the page asked for
 * @returns it, for `inject`
 */
export function from(
  address: string,
  headers: Record<string, string> = {},
  url = '/api/items/7?full=1',
) {
  return {
    method: 'GET' as const,
    url,
    headers: { 'x-forwarded-for': address, ...headers },
  };
}

/**
 * The header carrying a token.
 * @param token - the token
 * @returns the headers
 */
export function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}
