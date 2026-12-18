import type { AccessMode, AccessRangeInput, RateLimit } from '../types.ts';

import type { ParsedRange } from './addressRange.ts';
import { parseRange } from './addressRange.ts';

/**
 * The longest window of a limit: a day.
 */
export const MAX_WINDOW_MS = 86_400_000;

/**
 * A range as it is written: its text read, its limit settled.
 */
export interface CheckedRange {
  parsed: ParsedRange;
  label: string;
  policy: AccessRangeInput['policy'];
  limit: RateLimit | null;
  note: string;
  expiresAt: number | null;
}

/**
 * Read a range an operator wrote.
 *
 * - The range is kept as its network address and prefix.
 * - A limit is kept for the `limit` policy alone, and required by it.
 * - The label and the note are trimmed.
 * @param input - what the operator wrote
 * @returns the range, or the sentence that says what is wrong with it
 */
export function checkRange(input: AccessRangeInput): CheckedRange | string {
  const parsed = parseRange(input.cidr);
  if (parsed === undefined) {
    return `"${input.cidr}" is not an address nor a range such as 192.0.2.0/24.`;
  }
  const label = input.label.trim();
  if (label === '') return 'A range needs a label saying whose it is.';
  let limit: RateLimit | null = null;
  if (input.policy === 'limit') {
    if (input.limit === undefined || input.limit === null) {
      return 'A limited range needs its number of requests and its window.';
    }
    const problem = limitProblem(input.limit);
    if (problem !== undefined) return problem;
    limit = { ...input.limit };
  }
  return {
    parsed,
    label,
    policy: input.policy,
    limit,
    note: (input.note ?? '').trim(),
    expiresAt: input.expiresAt ?? null,
  };
}

/**
 * Read the settings an operator wrote.
 * @param input - what the operator wrote
 * @param input.mode - who is served when no range says
 * @param input.defaultLimit - the limit of each address no range names
 * @returns the settings, or the sentence that says what is wrong with them
 */
export function checkSettings(input: {
  mode: AccessMode;
  defaultLimit?: RateLimit | null;
}): { mode: AccessMode; defaultLimit: RateLimit | null } | string {
  const defaultLimit = input.defaultLimit ?? null;
  if (defaultLimit !== null) {
    const problem = limitProblem(defaultLimit);
    if (problem !== undefined) return problem;
  }
  return {
    mode: input.mode,
    defaultLimit:
      defaultLimit === null ? null : { ...defaultLimit, scope: 'address' },
  };
}

/**
 * What is wrong with a limit.
 * @param limit - the limit
 * @returns the sentence, or undefined when it is right
 */
function limitProblem(limit: RateLimit): string | undefined {
  if (!Number.isInteger(limit.requests) || limit.requests < 1) {
    return 'A limit counts at least one request.';
  }
  if (
    !Number.isInteger(limit.windowMs) ||
    limit.windowMs < 1000 ||
    limit.windowMs > MAX_WINDOW_MS
  ) {
    return 'A limit window lasts from one second to one day.';
  }
  return undefined;
}
