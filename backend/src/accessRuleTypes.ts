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
 * does not name. A line follows the one it is under for what it leaves null:
 * a part its route, a route every route.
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
  /**
   * What it allows; null for what the line above allows. Never null on the
   * line for every route.
   */
  policy: AccessPolicy | null;
  /**
   * The limits of the `limit` policy, the shortest window first, every one of
   * them held; empty for the other policies. Each route is counted alone, its
   * parts together but for those whose line has a policy of its own.
   */
  limits: RateLimit[];
  /**
   * Whether it serves only the holders of a token of the rule: a request
   * without one is answered 401. Null for what the line above says. Never null
   * on the line for every route.
   */
  needsToken: boolean | null;
}

/**
 * Whose requests a rule names.
 *
 * - `token`: those carrying its token, from the addresses of its rule.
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
 *
 * A token belongs to a rule: whoever sends it is judged by that rule, with a
 * token, from the rule's addresses. Its addresses are those of its rule, read
 * again at every request; each token is counted alone.
 */
export interface AccessRule {
  id: number;
  kind: AccessRuleKind;
  /**
   * Whose token it is, or who the addresses belong to.
   */
  label: string;
  /**
   * The rule a token belongs to; null for the other rules.
   */
  parentId: number | null;
  /**
   * Whether the rule is skipped, as if it were removed: its addresses follow
   * the next rule naming them, and its tokens are refused. Everyone's never
   * is.
   */
  disabled: boolean;
  /**
   * The addresses it names: ranges, `192.0.2.0/24` or `2001:db8::/32`, and
   * host names, `lab.example.org`. Empty for any address.
   */
  addresses: string[];
  /**
   * The last characters of its token, to tell it from the others; null for a
   * rule without one.
   */
  hint: string | null;
  /**
   * Whether its token can be read again: false for a token created before
   * tokens were kept, and for a rule without one.
   */
  isTokenKept: boolean;
  /**
   * What it allows, route by route: each route before its parts, and the line
   * for every other route first, which refuses them unless an operator wrote
   * otherwise. Empty for a token: its rule's lines decide.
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
 * A token itself, for an operator who may create one.
 */
export interface AccessToken {
  /**
   * The token, sent as `Authorization: Bearer <token>`.
   */
  token: string;
}

/**
 * A token just created, with its rule.
 */
export interface CreatedAccessToken extends AccessRule, AccessToken {}

/**
 * A token as written by an operator, for a rule.
 */
export interface AccessTokenInput {
  /**
   * Whose token it is.
   */
  label: string;
  /**
   * When it ends, in unix milliseconds.
   * @default null — it never does
   */
  expiresAt?: number | null;
}

/**
 * A rule as written by an operator. A token is created with
 * `AccessTokenInput`.
 */
export interface AccessRuleInput {
  kind: Exclude<AccessRuleKind, 'token'>;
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
   * @default 'address'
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
  /**
   * @default null — what the line above allows; `block` on the line for every route
   */
  policy?: AccessPolicy | null;
  /**
   * Required by the `limit` policy, ignored by the others.
   * @default []
   */
  limits?: RateLimit[];
  /**
   * Whether it serves only the holders of a token of the rule.
   * @default null — what the line above says; false on the line for every route
   */
  needsToken?: boolean | null;
}
