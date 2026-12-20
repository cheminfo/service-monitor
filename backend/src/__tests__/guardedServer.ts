import { tmpdir } from 'node:os';

import Fastify from 'fastify';
import { onTestFinished } from 'vitest';

import { checkRule } from '../access/accessInput.ts';
import { createToken } from '../access/accessToken.ts';
import type { AccessGuardOptions } from '../access/guardAccess.ts';
import { guardAccess } from '../access/guardAccess.ts';
import { serviceMonitorPlugin } from '../plugin.ts';
import { recordRequests } from '../requests/recordRequests.ts';
import { annotateRequest } from '../requests/requestState.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type {
  AccessPolicy,
  AccessRuleInput,
  RateLimit,
  RouteRuleInput,
} from '../types.ts';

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
 * Write the rule of a new token to a store.
 * @param store - the store
 * @param label - whose token it is
 * @param allowed - what it may do: on every route, or route by route
 * @param rest - the rest of the rule, as an operator writes it
 * @returns the token itself, and its rule
 */
export async function addToken(
  store: MonitorStore,
  label: string,
  allowed: AccessPolicy | RouteRuleInput[],
  rest: Partial<AccessRuleInput> = {},
) {
  const routes = typeof allowed === 'string' ? everywhere(allowed) : allowed;
  const input = { kind: 'token', label, routes, ...rest } as const;
  const { token, ...secret } = await createToken();
  const rule = store.access.rules.add(checked(input), null, Date.now(), secret);
  return { token, rule: written(rule) };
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
