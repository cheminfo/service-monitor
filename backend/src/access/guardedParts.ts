import type { FastifyRequest } from 'fastify';

/**
 * The parts of a route with rules of their own, such as a costly algorithm
 * chosen by a parameter.
 */
export interface GuardedParts {
  /**
   * Their names, such as `/v1/items?mode=full`: shown to the operator beside
   * the routes.
   */
  names: readonly string[];
  /**
   * The part a request asks for, one of `names`; undefined for the rest of
   * its route. It reads the parameters validated, the body included.
   */
  partOf: (request: FastifyRequest) => string | undefined;
  /**
   * Whether they need a token from the first request.
   *
   * - A token opens those its rule covers, "every route" included.
   * - A rule for addresses or for everyone opens only those it names.
   * - Any other request is answered 401, a database written before included.
   * @default false
   */
  needsToken?: boolean;
}
