/**
 * The shapes of the access rules as the routes answer them. The frontend
 * package holds the same file.
 */

import type { AccessPolicy, AccessRule, RateLimit } from './accessRuleTypes.ts';
import type { RefusalReason, RequestCounts } from './requestTypes.ts';

/**
 * What is said to a refused client.
 */
export interface AccessSettings {
  /**
   * What a refused client is told after the reason, such as where to ask for
   * more access; null for `defaultRefusalMessage`.
   */
  refusalMessage: string | null;
  /**
   * What the service says when the operator wrote nothing.
   */
  defaultRefusalMessage: string;
  /**
   * What the parts of the routes are, in lowercase, such as `algorithm`; null
   * when no route has any.
   */
  partName: string | null;
  /**
   * When the settings were last changed, in unix milliseconds; null before.
   */
  updatedAt: number | null;
  changedBy: string | null;
}

/**
 * The settings as written by an operator.
 */
export interface AccessSettingsInput {
  /**
   * @default null — what the service says by default
   */
  refusalMessage?: string | null;
}

/**
 * A route the rules guard, or a part of one.
 */
export interface GuardedRoute {
  /**
   * The route as declared: `/v1/items/:id`.
   */
  route: string;
  /**
   * The part; null for the route itself.
   */
  part: string | null;
}

/**
 * Every rule with its requests in a period.
 */
export interface AccessResponse {
  from: number;
  to: number;
  settings: AccessSettings;
  /**
   * The routes the rules guard, each before its parts.
   */
  routes: GuardedRoute[];
  /**
   * The rules, in the order they are tried: the tokens', the addresses', the
   * most specific range first, then everyone's. A token is listed with its
   * requests, as any rule.
   */
  rules: AccessRuleView[];
  /**
   * The host names the rules hold, and the addresses they stand for.
   */
  hosts: AccessHost[];
}

/**
 * A rule, what it was asked in a period, and what is used of its limits.
 */
export interface AccessRuleView extends AccessRule {
  counts: AccessCounts;
  /**
   * The limits in use, for a rule whose requests count together; empty for
   * the others.
   */
  usage: RouteUsage[];
}

/**
 * Whether a rule is skipped, as written by an operator.
 */
export interface AccessRuleStateInput {
  disabled: boolean;
}

/**
 * The requests a rule decided in a period.
 */
export interface AccessCounts extends RequestCounts {
  blocked: number;
  limited: number;
  /**
   * The addresses that sent one.
   */
  addresses: number;
  /**
   * When one last arrived, in unix milliseconds; null when none did.
   */
  lastAt: number | null;
}

/**
 * How much of a limit is used now.
 */
export interface LimitUsage extends RateLimit {
  used: number;
  /**
   * When the window ends, in unix milliseconds; null when none is running.
   */
  endsAt: number | null;
}

/**
 * How much of a limit is used now on a route.
 */
export interface RouteUsage extends LimitUsage {
  route: string;
  /**
   * The part counted alone, since the rule names it; null for all the others
   * together.
   */
  part: string | null;
}

/**
 * A host name a rule holds. It is looked up again every few minutes, so a
 * rule follows a machine whose address changes.
 */
export interface AccessHost {
  host: string;
  /**
   * The addresses it last stood for; empty when it never resolved.
   */
  addresses: string[];
  /**
   * When it was last looked up, in unix milliseconds.
   */
  checkedAt: number;
  /**
   * Why the last lookup failed, its addresses being kept; null when it did
   * not.
   */
  error: string | null;
}

/**
 * What the rules say of a request.
 */
export interface AccessDecision {
  /**
   * The address, as the rules read it: an IPv4 address mapped into IPv6 is
   * read as IPv4.
   */
  address: string;
  /**
   * The route as declared; null when none was given.
   */
  route: string | null;
  /**
   * The part of the route asked for; null when none was.
   */
  part: string | null;
  /**
   * The part when its line has a policy of its own, its requests then being
   * counted alone; null when the rule's line for the route, or for every one,
   * decides.
   */
  namedPart: string | null;
  /**
   * Whether the line that decides serves only the holders of a token: the
   * verdict is then `block` without one.
   */
  needsToken: boolean;
  /**
   * The rule that decides, a token's when one is accepted; null for a token no
   * rule knows.
   */
  rule: AccessRule | null;
  verdict: AccessPolicy;
  /**
   * The limits it is held to, for the `limit` verdict; empty otherwise.
   */
  limits: RateLimit[];
  /**
   * Why it is refused, for the `block` verdict; null otherwise.
   */
  refusal: RefusalReason | null;
  /**
   * Why, in one sentence for the operator: it names the rule.
   */
  reason: string;
}

/**
 * What the rules say of an address without a token, on each route, and on the
 * parts they treat otherwise than their route.
 */
export interface AddressCheckResponse {
  /**
   * The address, as the rules read it.
   */
  address: string;
  routes: Array<AccessDecision & { route: string; usage: LimitUsage[] }>;
}
