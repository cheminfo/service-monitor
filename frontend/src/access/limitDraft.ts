import { spellInterval } from '../jobs/jobWords.ts';
import type { RateLimit } from '../types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The windows a limit is offered for, the shortest first.
 */
export const WINDOWS: readonly number[] = [
  MINUTE,
  5 * MINUTE,
  15 * MINUTE,
  HOUR,
  6 * HOUR,
  DAY,
  7 * DAY,
  30 * DAY,
];

/**
 * Limits as they are typed: the text of each window's field, blank for none.
 */
export type LimitDraft = Readonly<Record<number, string>>;

/**
 * The fields limits start from.
 * @param limits - the limits
 * @returns the text of each window limited
 */
export function draftOfLimits(limits: readonly RateLimit[]): LimitDraft {
  const draft: Record<number, string> = {};
  for (const { requests, windowMs } of limits) {
    draft[windowMs] = String(requests);
  }
  return draft;
}

/**
 * The windows to show: the ones offered, and any other a rule limits.
 * @param rules - the rules
 * @returns the windows, the shortest first
 */
export function windowsOf(
  rules: Iterable<{ routes: ReadonlyArray<{ limits: readonly RateLimit[] }> }>,
): number[] {
  const windows = new Set(WINDOWS);
  for (const { routes } of rules) {
    for (const { limits } of routes) {
      for (const { windowMs } of limits) windows.add(windowMs);
    }
  }
  return [...windows].toSorted((a, b) => a - b);
}

/**
 * The limits typed. A blank field is no limit.
 * @param draft - the fields
 * @returns the limits, the shortest window first, or the sentence that says which field is wrong
 */
export function limitsOfDraft(draft: LimitDraft): RateLimit[] | string {
  const limits: RateLimit[] = [];
  for (const [key, typed] of Object.entries(draft)) {
    const windowMs = Number(key);
    const text = typed.trim();
    if (text === '') continue;
    const requests = Number(text);
    if (!Number.isInteger(requests) || requests < 1) {
      return `"${text}" in ${spellInterval(windowMs)} is not a number of requests.`;
    }
    limits.push({ requests, windowMs });
  }
  return limits.toSorted((a, b) => a.windowMs - b.windowMs);
}
