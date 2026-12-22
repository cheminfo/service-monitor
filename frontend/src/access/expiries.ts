const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * When a rule or a token may end.
 */
export const EXPIRIES: ReadonlyArray<{
  value: string;
  label: string;
  ms: number;
}> = [
  { value: 'never', label: 'Never', ms: 0 },
  { value: 'hour', label: 'In an hour', ms: HOUR },
  { value: 'day', label: 'In a day', ms: DAY },
  { value: 'week', label: 'In a week', ms: 7 * DAY },
  { value: 'month', label: 'In 30 days', ms: 30 * DAY },
  { value: 'year', label: 'In a year', ms: 365 * DAY },
];

/**
 * When something picked among `EXPIRIES` ends.
 * @param expiry - the id of the expiry
 * @param now - the current instant, in unix milliseconds
 * @returns the instant, in unix milliseconds; null when it never does
 */
export function expiresAtOf(expiry: string, now: number): number | null {
  const ms = EXPIRIES.find((one) => one.value === expiry)?.ms ?? 0;
  return ms > 0 ? now + ms : null;
}
