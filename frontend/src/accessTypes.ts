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
 * Every rule with its requests in a period.
 */
export interface AccessResponse {
  from: number;
  to: number;
  settings: AccessSettings;
  /**
   * The routes the rules guard, as declared.
   */
  routes: string[];
  /**
   * The rules: everyone's, then the addresses', then the tokens', by label.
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
   * The rule that decides; null for a token no rule knows.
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
 * What the rules say of an address without a token, on each route.
 */
export interface AddressCheckResponse {
  /**
   * The address, as the rules read it.
   */
  address: string;
  routes: Array<AccessDecision & { route: string; usage: LimitUsage[] }>;
}
