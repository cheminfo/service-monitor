import type { RateLimit } from '../types.ts';

/**
 * Limits in words: `100 requests every hour and 1000 every day`.
 * @param limits - the limits, the shortest window first
 * @returns the words; `no limit` when there is none
 */
export function spellLimits(limits: readonly RateLimit[]): string {
  const parts: string[] = [];
  for (const { requests, windowMs } of limits) {
    const unit = parts.length > 0 ? '' : ` request${requests === 1 ? '' : 's'}`;
    parts.push(`${requests}${unit} every ${spellWindow(windowMs)}`);
  }
  const last = parts.pop();
  if (last === undefined) return 'no limit';
  return parts.length === 0 ? last : `${parts.join(', ')} and ${last}`;
}

/**
 * A window in words: `minute`, `10 minutes`, `90 seconds`.
 * @param windowMs - the window, in milliseconds
 * @returns the words
 */
export function spellWindow(windowMs: number): string {
  const units: Array<[number, string]> = [
    [86_400_000, 'day'],
    [3_600_000, 'hour'],
    [60_000, 'minute'],
    [1000, 'second'],
  ];
  for (const [size, name] of units) {
    if (windowMs % size === 0) {
      const count = windowMs / size;
      return count === 1 ? name : `${count} ${name}s`;
    }
  }
  return `${windowMs} ms`;
}
