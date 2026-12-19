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
 * @param row - what it allows on a route; a null route is every one it does not name
 * @param windowMs - the window of the limit
 * @returns the most used on one route; 0 when none is
 */
export function usedOf(
  rule: Pick<AccessRuleView, 'routes' | 'usage'>,
  row: RouteRule,
  windowMs: number,
): number {
  const named = new Set<string | null>();
  for (const { route } of rule.routes) named.add(route);
  let most = 0;
  for (const usage of rule.usage) {
    if (usage.windowMs !== windowMs) continue;
    const isOfRow =
      row.route === null ? !named.has(usage.route) : row.route === usage.route;
    if (isOfRow && usage.used > most) most = usage.used;
  }
  return most;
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
