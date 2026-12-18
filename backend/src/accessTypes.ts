/**
 * The shapes of the access rules the routes answer and take. The frontend
 * package holds the same file.
 */

import type { RequestCounts } from './requestTypes.ts';

/**
 * What a range of addresses may do: everything, a number of requests in a
 * window, or nothing.
 */
export type AccessPolicy = 'allow' | 'limit' | 'block';

/**
 * Whose requests a limit counts together: each address of the range on its
 * own, or the whole range at once.
 */
export type RateLimitScope = 'address' | 'range';

/**
 * A number of requests in a window of time.
 */
export interface RateLimit {
  /**
   * The most requests counted in a window.
   */
  requests: number;
  /**
   * The window, in milliseconds.
   */
  windowMs: number;
  scope: RateLimitScope;
}

/**
 * A range of addresses and its rule.
 */
export interface AccessRange {
  id: number;
  /**
   * The range, as an address and the bits of its prefix: `192.0.2.0/24`,
   * `2001:db8::/32`. A single address is `/32`, or `/128` for IPv6.
   */
  cidr: string;
  /**
   * Who the addresses belong to.
   */
  label: string;
  policy: AccessPolicy;
  /**
   * The limit of a `limit` range; null for the other policies.
   */
  limit: RateLimit | null;
  note: string;
  /**
   * When the rule ends, in unix milliseconds; null when it never does.
   */
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  /**
   * Who last changed it, when the host names the reader.
   */
  changedBy: string | null;
}

/**
 * A range as written by an operator: everything the service does not set.
 */
export interface AccessRangeInput {
  cidr: string;
  label: string;
  policy: AccessPolicy;
  /**
   * Required by the `limit` policy, ignored by the others.
   * @default null
   */
  limit?: RateLimit | null;
  /**
   * @default ''
   */
  note?: string;
  /**
   * @default null — the rule never ends
   */
  expiresAt?: number | null;
}

/**
 * Who may send requests when no range says.
 *
 * - `open`: every address, each held to `defaultLimit` when it is set.
 * - `listed`: only the addresses of an `allow` or `limit` range.
 */
export type AccessMode = 'open' | 'listed';

/**
 * The rules that hold for an address no range names.
 */
export interface AccessSettings {
  mode: AccessMode;
  /**
   * The limit of each address no range names, in the `open` mode; null for
   * none. Its scope is always the address.
   */
  defaultLimit: RateLimit | null;
  /**
   * When the settings were last changed, in unix milliseconds; null before.
   */
  updatedAt: number | null;
  changedBy: string | null;
}

/**
 * Every range, each with its requests in a period, and the settings.
 */
export interface AccessRangesResponse {
  from: number;
  to: number;
  settings: AccessSettings;
  ranges: Array<AccessRange & { counts: AccessRangeCounts }>;
}

/**
 * The requests the addresses of a range sent in a period, counted for the
 * range they fall in most specifically.
 */
export interface AccessRangeCounts extends RequestCounts {
  blocked: number;
  limited: number;
  /**
   * The addresses of the range that sent one.
   */
  addresses: number;
  /**
   * When one last arrived, in unix milliseconds; null when none did.
   */
  lastAt: number | null;
}

/**
 * What the rules say of an address.
 */
export interface AccessDecision {
  /**
   * The address, as the rules read it: an IPv4 address mapped into IPv6 is
   * read as IPv4.
   */
  address: string;
  /**
   * The most specific range it falls in that has not expired, or null.
   */
  range: AccessRange | null;
  verdict: 'allow' | 'limit' | 'block';
  /**
   * The limit it is held to, for the `limit` verdict.
   */
  limit: RateLimit | null;
  /**
   * Why, in one sentence.
   */
  reason: string;
}
