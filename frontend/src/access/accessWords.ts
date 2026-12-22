import type { Intent } from '@blueprintjs/core';

import { spellInterval } from '../jobs/jobWords.ts';
import type {
  AccessPolicy,
  AccessRuleView,
  LimitUsage,
  RefusalReason,
  RequestAccess,
  RequestEntry,
  RouteRule,
} from '../types.ts';

/**
 * How a rule's tag says it.
 */
export const POLICY_TAGS: Readonly<
  Record<AccessPolicy, { text: string; intent: Intent }>
> = {
  allow: { text: 'Unlimited', intent: 'success' },
  limit: { text: 'Limited', intent: 'warning' },
  block: { text: 'Refused', intent: 'danger' },
};

/**
 * How the tag of a line closed to whoever has no token says it.
 */
export const NEEDS_TOKEN = { text: 'Needs a token', intent: 'none' } as const;

/**
 * How a request's tag says what the rules did with it.
 */
export const ACCESS_TAGS: Readonly<
  Record<RequestAccess, { text: string; intent: Intent }>
> = {
  allowed: { text: 'Served', intent: 'none' },
  limited: { text: 'Over its limit', intent: 'warning' },
  blocked: { text: 'Refused', intent: 'danger' },
};

const REFUSALS: Readonly<Record<RefusalReason, string>> = {
  blocked: 'Address refused',
  unlisted: 'Everyone refused',
  limit: 'Over its limit',
  tokenNeeded: 'Token needed',
  tokenRefused: 'Token refused',
};

/**
 * Why a request was refused, in words.
 * @param key - the reason
 * @returns its words; the key itself when it is not a reason known here
 */
export function refusalWords(key: string): string {
  return REFUSALS[key as RefusalReason] ?? key;
}

/**
 * What the rules did with requests, in words.
 * @param key - the access of a group of requests
 * @returns its words; the key itself when it is not one known here
 */
export function accessWords(key: string): string {
  return ACCESS_TAGS[key as RequestAccess]?.text ?? key;
}

/**
 * How much of each limit is used, in a table cell: `12 of 100 / 1 h`.
 * @param usage - the limits and their use
 * @returns the words; `—` when there is no limit
 */
export function usageWords(usage: readonly LimitUsage[]): string {
  if (usage.length === 0) return '—';
  const parts: string[] = [];
  for (const { used, requests, windowMs } of usage) {
    parts.push(`${used} of ${requests} / ${spellInterval(windowMs)}`);
  }
  return parts.join(', ');
}

/**
 * How much of a limit is used now, by a rule whose requests count together.
 * @param rule - the rule
 * @param row - what it allows; a null route is every one it does not name, a null part likewise
 * @param windowMs - the window of the limit
 * @returns the most used on one route; 0 when none is
 */
export function usedOf(
  rule: Pick<AccessRuleView, 'routes' | 'usage'>,
  row: RouteRule,
  windowMs: number,
): number {
  const named = new Set<string | null>();
  for (const { route, part, policy } of rule.routes) {
    if (part === null && policy !== null) named.add(route);
  }
  let most = 0;
  for (const { route, part, windowMs: counted, used } of rule.usage) {
    if (counted !== windowMs || part !== row.part) continue;
    const isOfRow =
      row.route === null ? !named.has(route) : row.route === route;
    if (isOfRow && used > most) most = used;
  }
  return most;
}

/**
 * What a rule says of a route or of a part of it.
 *
 * - The policy and the limits come from its line for the part, else for the
 *   route, else for everything else: the first of them that has a policy.
 * - Whether a token is needed comes from the first of them that says it.
 * @param rule - the rule
 * @param place - the route and the part
 * @returns the line that gives the policy, undefined when none covers it, and whether a token is needed
 */
export function resolvedOf(
  rule: Pick<AccessRuleView, 'routes'>,
  place: Pick<RouteRule, 'route' | 'part'>,
): { said: RouteRule | undefined; needsToken: boolean } {
  let ofPart: RouteRule | undefined;
  let ofRoute: RouteRule | undefined;
  let ofOthers: RouteRule | undefined;
  for (const line of rule.routes) {
    if (line.route === null) ofOthers = line;
    else if (line.route !== place.route) continue;
    else if (line.part === null) ofRoute = line;
    else if (place.part !== null && line.part === place.part) ofPart = line;
  }
  let said: RouteRule | undefined;
  let needsToken: boolean | null = null;
  for (const line of [ofPart, ofRoute, ofOthers]) {
    if (line === undefined) continue;
    if (said === undefined && line.policy !== null) said = line;
    needsToken ??= line.needsToken;
  }
  return { said, needsToken: needsToken ?? false };
}

/**
 * The intent of an answer's status: a server error is danger, a client error
 * a warning.
 * @param status - the HTTP status
 * @returns the intent
 */
export function statusIntent(status: RequestEntry['status']): Intent {
  if (status >= 500) return 'danger';
  if (status >= 400) return 'warning';
  return 'none';
}
