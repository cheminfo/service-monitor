import type { Intent } from '@blueprintjs/core';

import { spellInterval } from '../jobs/jobWords.ts';
import type {
  AccessPolicy,
  RateLimit,
  RequestAccess,
  RequestEntry,
} from '../types.ts';

/**
 * How a rule's tag says it.
 */
export const POLICY_TAGS: Readonly<
  Record<AccessPolicy, { text: string; intent: Intent }>
> = {
  allow: { text: 'Allowed', intent: 'success' },
  limit: { text: 'Limited', intent: 'warning' },
  block: { text: 'Blocked', intent: 'danger' },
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

/**
 * The windows a limit is counted over, the shortest first.
 */
export const LIMIT_WINDOWS: ReadonlyArray<{ windowMs: number; title: string }> =
  [
    { windowMs: 60_000, title: 'minute' },
    { windowMs: 600_000, title: '10 minutes' },
    { windowMs: 3_600_000, title: 'hour' },
    { windowMs: 86_400_000, title: 'day' },
  ];

/**
 * A limit, in a table cell: `100 / 1 h per address`.
 * @param limit - the limit, or null for none
 * @returns its words; `—` when there is none
 */
export function limitWords(limit: RateLimit | null): string {
  if (limit === null) return '—';
  const scope = limit.scope === 'range' ? 'for the range' : 'per address';
  return `${limit.requests} / ${spellInterval(limit.windowMs)} ${scope}`;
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
