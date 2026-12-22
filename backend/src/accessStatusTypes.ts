/**
 * The shapes of what a client reads of its own access. The frontend package
 * holds the same file.
 */

import type { AccessPolicy } from './accessRuleTypes.ts';
import type { LimitUsage } from './accessTypes.ts';

/**
 * What the rules say of the address asking, and of the token it sends: what a
 * client reads of itself. It names no rule, whose label and note are the
 * operator's own.
 */
export interface AccessStatusResponse {
  /**
   * The address, as the rules read it.
   */
  address: string;
  /**
   * Whether a rule names the address, rather than everyone's alone.
   */
  hasOwnRule: boolean;
  /**
   * What the token sent opens; null when none was sent.
   */
  token: AccessStatusToken | null;
  /**
   * What the parts of the routes are, such as `algorithm`; null when no route
   * has any.
   */
  partName: string | null;
  /**
   * What the address may send on each route, with the token when it is
   * accepted, and on each part the rules treat otherwise than its route.
   */
  routes: AccessStatusRoute[];
  /**
   * What the address sent over the last day, week and 30 days.
   */
  requests: AccessStatusCounts[];
}

/**
 * A token a client sent, as it reads it.
 */
export interface AccessStatusToken {
  /**
   * Whether it is accepted from this address.
   */
  isAccepted: boolean;
  /**
   * Why it is not, in a sentence; null when it is.
   */
  problem: string | null;
  /**
   * The route it opens; null for a token not known.
   */
  route: string | null;
  /**
   * The part of the route it opens; null for a token not known.
   */
  part: string | null;
  /**
   * When it ends, in unix milliseconds; null when it never does.
   */
  expiresAt: number | null;
}

/**
 * What a client may send on a route, or on a part of one.
 */
export interface AccessStatusRoute {
  route: string;
  /**
   * The part; null for the route itself.
   */
  part: string | null;
  verdict: AccessPolicy;
  /**
   * Whether a token is needed: the verdict is then `block` without one.
   */
  needsToken: boolean;
  /**
   * Whether the token sent decides here.
   */
  byToken: boolean;
  /**
   * The limits, and what is used of each now.
   */
  usage: LimitUsage[];
}

/**
 * The requests an address sent over some days.
 */
export interface AccessStatusCounts {
  days: number;
  served: number;
  refused: number;
}
