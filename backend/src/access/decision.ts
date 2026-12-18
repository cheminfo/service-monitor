import type {
  AccessDecision,
  AccessRange,
  AccessSettings,
  RateLimit,
} from '../types.ts';

/**
 * What the rules say of an address, given the range it falls in most
 * specifically.
 *
 * - A range's policy decides for its addresses.
 * - With no range, the `listed` mode refuses the address; the `open` mode
 *   serves it, held to the default limit when one is set.
 * @param address - the address, as the rules read it
 * @param range - the most specific range that has not expired, or null
 * @param settings - the rule for the addresses no range names
 * @returns the decision
 */
export function decisionFor(
  address: string,
  range: AccessRange | null,
  settings: AccessSettings,
): AccessDecision {
  if (range !== null) {
    const name = `${range.cidr} (${range.label})`;
    if (range.policy === 'block') {
      return {
        address,
        range,
        verdict: 'block',
        limit: null,
        reason: `${name} is blocked.`,
      };
    }
    if (range.policy === 'limit' && range.limit !== null) {
      return {
        address,
        range,
        verdict: 'limit',
        limit: range.limit,
        reason: `${name} is held to ${spellLimit(range.limit)}.`,
      };
    }
    return {
      address,
      range,
      verdict: 'allow',
      limit: null,
      reason: `${name} is served without limit.`,
    };
  }
  if (settings.mode === 'listed') {
    return {
      address,
      range,
      verdict: 'block',
      limit: null,
      reason: 'No range lists this address, and only listed ranges are served.',
    };
  }
  if (settings.defaultLimit !== null) {
    return {
      address,
      range,
      verdict: 'limit',
      limit: settings.defaultLimit,
      reason: `No range names this address, so it is held to the default ${spellLimit(settings.defaultLimit)}.`,
    };
  }
  return {
    address,
    range,
    verdict: 'allow',
    limit: null,
    reason: 'No range names this address, and every address is served.',
  };
}

/**
 * A limit in words: `100 requests per minute, for each address`.
 * @param limit - the limit
 * @returns the words
 */
export function spellLimit(limit: RateLimit): string {
  const requests = `${limit.requests} request${limit.requests === 1 ? '' : 's'}`;
  const who = limit.scope === 'range' ? 'for the whole range' : 'per address';
  return `${requests} every ${spellWindow(limit.windowMs)}, ${who}`;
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
