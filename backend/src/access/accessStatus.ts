import type { FastifyInstance } from 'fastify';

import type { StoreSource } from '../plugin.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import { storeOpener } from '../store/storeOpener.ts';
import type { AccessStatusResponse, AccessStatusToken } from '../types.ts';

import { checkAddress } from './accessCounts.ts';
import { hashToken, presentedToken } from './accessToken.ts';
import type { TokenProblem } from './ruleSet.ts';

/**
 * Where `registerAccessStatus` reads the rules, and where it answers.
 */
export interface AccessStatusOptions {
  store: StoreSource;
  /**
   * The route, under the scope's prefix.
   * @default '/access/status'
   */
  path?: string;
  /**
   * The tags of the route in the API documentation.
   * @default ['monitor']
   */
  tags?: string[];
}

/**
 * The spans of days a client's requests are counted over.
 */
const SPANS = [1, 7, 30];

/**
 * Register a route that tells a client what the rules say of it: of its
 * address, and of the token it sends as `Authorization: Bearer <token>`. It
 * needs no sign-in, and names no rule.
 *
 * Register it outside the scope `guardAccess` judges, so a client past its
 * limits still reads why.
 * @param fastify - the scope
 * @param options - the store, and the route
 */
export function registerAccessStatus(
  fastify: FastifyInstance,
  options: AccessStatusOptions,
): void {
  const { path = '/access/status', tags } = options;
  const store = storeOpener(options.store);
  fastify.get(
    path,
    {
      schema: documented({
        summary: 'What the access rules allow the address asking',
        description:
          'What the address may send on each route, what it used of its limits, and what it sent over the last day, week and 30 days. With a token as `Authorization: Bearer <token>`, what the token adds.',
        ...(tags === undefined ? {} : { tags }),
      }),
    },
    async (request, reply): Promise<AccessStatusResponse> => {
      const token = presentedToken(request);
      const tokenHash =
        token === undefined ? undefined : await hashToken(token);
      reply.header('cache-control', 'no-store');
      return accessStatusOf(await store(), request.ip, Date.now(), tokenHash);
    },
  );
}

/**
 * What the rules say of an address, and of the token it sends.
 * @param store - the store
 * @param address - the address
 * @param now - the current instant, in unix milliseconds
 * @param tokenHash - the hash of its token, from `hashToken`
 * @returns the answer
 */
export function accessStatusOf(
  store: MonitorStore,
  address: string,
  now: number,
  tokenHash?: string,
): AccessStatusResponse {
  const { access, requests } = store;
  const found =
    tokenHash === undefined ? undefined : access.token(tokenHash, address, now);
  const isAccepted = found !== undefined && found.problem === undefined;
  const checked = checkAddress(
    store,
    address,
    now,
    isAccepted ? tokenHash : undefined,
  );
  const read = checked.address;
  const routes: AccessStatusResponse['routes'] = [];
  for (const decision of checked.routes) {
    const { route, part, verdict, needsToken, usage, rule } = decision;
    const byToken = rule?.kind === 'token';
    routes.push({ route, part, verdict, needsToken, byToken, usage });
  }
  let token: AccessStatusToken | null = null;
  if (found !== undefined) {
    const { rule, problem } = found;
    const line = rule?.routes[0];
    token = {
      isAccepted,
      problem: problem === undefined ? null : PROBLEMS[problem](read),
      route: line?.route ?? null,
      part: line?.part ?? null,
      expiresAt: rule?.expiresAt ?? null,
    };
  }
  return {
    address: read,
    hasOwnRule: access.attribution(now)(read) !== null,
    token,
    partName: access.settings().partName,
    routes,
    requests: requests.addressRecent(read, now, SPANS),
  };
}

const PROBLEMS: Readonly<Record<TokenProblem, (address: string) => string>> = {
  unknown: () => 'This token is not known.',
  ended: () => 'This token has ended.',
  disabled: () => 'This token is disabled.',
  otherAddress: (address) => `This token is not for ${address}.`,
};
