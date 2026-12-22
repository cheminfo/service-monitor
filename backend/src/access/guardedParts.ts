import type { FastifyRequest } from 'fastify';

import type { GuardedRoute } from '../types.ts';

/**
 * A part of a route with rules of its own.
 */
export interface GuardedPart {
  /**
   * The route as declared: `/v1/items`.
   */
  route: string;
  /**
   * What `partOf` answers for it: `full`.
   */
  part: string;
  /**
   * Whether it needs a token from the first request.
   *
   * - A token made for it opens it, from the addresses of the token's rule
   *   and within that rule's limits.
   * - A rule for addresses or for everyone opens it only when it names it.
   * - Any other request is answered 401, a database written before included.
   * @default false
   */
  needsToken?: boolean;
}

/**
 * The parts of the routes with rules of their own, such as a costly algorithm
 * chosen by a parameter.
 */
export interface GuardedParts {
  /**
   * What they are, in lowercase, such as `algorithm`: the heading of their
   * column, and the word a refused client reads before theirs.
   */
  name: string;
  /**
   * Each part, on each route that has it.
   */
  parts: readonly GuardedPart[];
  /**
   * The part a request asks for; undefined when it asks for none. One that is
   * not in `parts` for its route is judged as the route alone. It reads the
   * parameters validated, the body included.
   */
  partOf: (request: FastifyRequest) => string | undefined;
}

/**
 * The routes of a scope the rules name, then the parts of them.
 * @param urls - those routes, as declared
 * @param guarded - the parts
 * @returns them, to declare to the store
 * @throws {Error} When a part is of a route the scope does not have, which would leave it open.
 */
export function routesToGuard(
  urls: ReadonlySet<string>,
  guarded: GuardedParts | undefined,
): GuardedRoute[] {
  const routes: GuardedRoute[] = [];
  for (const route of urls) {
    routes.push({ route, part: null, needsToken: false });
  }
  for (const { route, part, needsToken = false } of guarded?.parts ?? []) {
    if (!urls.has(route)) {
      throw new Error(
        `The part "${part}" is of ${route}, a route this scope does not have`,
      );
    }
    routes.push({ route, part, needsToken });
  }
  return routes;
}

/**
 * Read the part each request asks for.
 * @param guarded - the parts
 * @returns the part of a request; null when its route has no such part
 */
export function partReader(
  guarded: GuardedParts | undefined,
): (request: FastifyRequest) => string | null {
  if (guarded === undefined) return () => null;
  const known = new Set<string>();
  for (const { route, part } of guarded.parts) known.add(routeKey(route, part));
  return (request) => {
    const part = guarded.partOf(request);
    const { url = null } = request.routeOptions;
    if (part === undefined || !known.has(routeKey(url, part))) return null;
    return part;
  };
}

/**
 * One key for a route and one of its parts.
 * @param route - the route; null for every one
 * @param part - the part; null for the route alone
 * @returns the key: `/v1/items full`
 */
export function routeKey(route: string | null, part: string | null): string {
  const parts: string[] = [];
  if (route !== null) parts.push(route);
  if (part !== null) parts.push(part);
  return parts.join(' ');
}
