/**
 * The shape of an access rule: whose requests it names, and how many it lets
 * through on each route. The frontend package holds the same file.
 */

/**
 * What a rule allows on a route: everything, a number of requests in each
 * window, or nothing.
 */
export type AccessPolicy = 'allow' | 'limit' | 'block';

/**
 * A number of requests in a window of time. The window starts with the first
 * request counted in it, and the next one with the first request after it.
 */
export interface RateLimit {
  /**
   * The most requests served in a window.
   */
  requests: number;
  /**
   * The window, in milliseconds.
   */
  windowMs: number;
}

/**
 * What a rule allows on one route or one part of it, or on every route it
 * does not name.
 */
export interface RouteRule {
  /**
   * The route as declared, `/v1/items/:id`; null for every route the rule
   * does not name.
   */
  route: string | null;
  /**
   * The part of the route, such as an algorithm; null for every part the rule
   * does not name. Only a route has parts.
   */
  part: string | null;
  policy: AccessPolicy;
  /**
   * The limits of the `limit` policy, the shortest window first, every one of
   * them held; empty for the other policies. Each route is counted alone, its
   * parts together but for those the rule names.
   */
  limits: RateLimit[];
}

/**
 * Whose requests a rule names.
 *
 * - `token`: those carrying its token.
 * - `addresses`: those of its addresses.
 * - `everyone`: all the others. There is one, and it is never removed.
 */
export type AccessRuleKind = 'everyone' | 'addresses' | 'token';

/**
 * Whose requests the limits of a rule count together: each address on its
 * own, or everything the rule names.
 */
export type RateLimitScope = 'address' | 'rule';

/**
 * Who, on which routes, and how many requests.
 */
export interface AccessRule {
  id: number;
  kind: AccessRuleKind;
  /**
   * Whose token it is, or who the addresses belong to.
   */
  label: string;
  /**
   * The addresses it names: ranges, `192.0.2.0/24` or `2001:db8::/32`, and
   * host names, `lab.example.org`. Empty for any address.
   */
  addresses: string[];
  /**
   * The last characters of its token, to tell it from the others; null for a
   * rule without one. The token itself is never kept, only its hash.
   */
  hint: string | null;
  /**
   * What it allows, route by route; the one for every other route first. A
   * request on a route it does not cover is judged by the next rule.
   */
  routes: RouteRule[];
  limitScope: RateLimitScope;
  note: string;
  /**
   * When the rule ends, in unix milliseconds; null when it never does.
   */
  expiresAt: number | null;
  createdAt: number;
  /**
   * When it was last written, in unix milliseconds; null before.
   */
  updatedAt: number | null;
  /**
   * Who last changed it, when the host names the reader.
   */
  changedBy: string | null;
}

/**
 * A rule with the token just created for it: the only time it is answered.
 */
export interface CreatedAccessRule extends AccessRule {
  /**
   * The token, sent as `Authorization: Bearer <token>`.
   * @default undefined — the rule has none
   */
  token?: string;
}

/**
 * A rule as written by an operator.
 */
export interface AccessRuleInput {
  kind: AccessRuleKind;
  /**
   * Ignored for `everyone`, required otherwise.
   * @default ''
   */
  label?: string;
  /**
   * Ranges and host names. Required by `addresses`, ignored for `everyone`.
   * @default [] — any address
   */
  addresses?: string[];
  routes: RouteRuleInput[];
  /**
   * Always `address` for `everyone`.
   * @default 'address', or 'rule' for a token
   */
  limitScope?: RateLimitScope;
  /**
   * @default ''
   */
  note?: string;
  /**
   * Ignored for `everyone`.
   * @default null — the rule never ends
   */
  expiresAt?: number | null;
}

/**
 * What a rule allows on a route, as written by an operator.
 */
export interface RouteRuleInput {
  route: string | null;
  /**
   * @default null — every part the rule does not name
   */
  part?: string | null;
  policy: AccessPolicy;
  /**
   * Required by the `limit` policy, ignored by the others.
   * @default []
   */
  limits?: RateLimit[];
}
