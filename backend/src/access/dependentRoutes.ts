import type { GuardedRoute } from '../types.ts';

import { routeKey } from './guardedParts.ts';

/**
 * A route, or a part of one, as the rules name it.
 */
export interface GuardedPlace {
  /**
   * The route as declared: `/v1/items`.
   */
  route: string;
  /**
   * The part of the route.
   * @default undefined — the route itself
   */
  part?: string;
}

/**
 * The routes answered from others, each with the places it uses.
 */
export type DependentRoutes = Readonly<Record<string, readonly GuardedPlace[]>>;

/**
 * Check that each dependent route is judged somewhere: a mistyped name would
 * leave it open.
 * @param dependsOn - the dependent routes
 * @param urls - the routes registered, as declared
 * @param guarded - the routes the rules name, and their parts
 * @throws {Error} When the scope does not have the route, or the rules cannot name what it uses.
 */
export function checkDependentRoutes(
  dependsOn: DependentRoutes,
  urls: ReadonlySet<string>,
  guarded: readonly GuardedRoute[],
): void {
  const known = new Set<string>();
  for (const { route, part } of guarded) known.add(routeKey(route, part));
  for (const [dependent, places] of Object.entries(dependsOn)) {
    if (!urls.has(dependent)) {
      throw new Error(
        `${dependent} depends on others, and is a route this scope does not have`,
      );
    }
    if (places.length === 0) {
      throw new Error(`${dependent} depends on no route, so nothing judges it`);
    }
    for (const { route, part = null } of places) {
      const place = routeKey(route, part);
      if (known.has(place)) continue;
      throw new Error(
        `${dependent} depends on ${place}, which the rules cannot name`,
      );
    }
  }
}
