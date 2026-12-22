import type {
  AccessPolicy,
  AccessRule,
  AccessRuleInput,
  AccessSettingsInput,
  AccessTokenInput,
  RateLimit,
  RouteRule,
  RouteRuleInput,
} from '../types.ts';

import { parseHostName, parseRange } from './addressRange.ts';
import { routeKey } from './guardedParts.ts';

/**
 * The longest window of a limit: 31 days.
 */
export const MAX_WINDOW_MS = 31 * 86_400_000;

/**
 * What everyone's rule is called.
 */
export const EVERYONE = 'Everyone';

/**
 * A rule as it is written: its texts trimmed, its addresses and its limits
 * settled.
 */
export type CheckedRule = Pick<
  AccessRule,
  | 'kind'
  | 'label'
  | 'addresses'
  | 'routes'
  | 'limitScope'
  | 'note'
  | 'expiresAt'
>;

/**
 * A token as it is written: its label trimmed.
 */
export type CheckedToken = Required<AccessTokenInput>;

const CARRIERS: Readonly<Record<AccessRuleInput['kind'], string>> = {
  everyone: 'The rule of everyone',
  addresses: 'A rule of addresses',
};

/**
 * Read a rule an operator wrote.
 *
 * - A range is kept as its network address and prefix, a host name in
 *   lowercase, and each once.
 * - Everyone's rule names any address and never ends.
 * - A rule that says nothing of every route refuses what it does not name.
 * - The label and the note are trimmed.
 * @param input - what the operator wrote
 * @returns the rule, or the sentence that says what is wrong with it
 */
export function checkRule(input: AccessRuleInput): CheckedRule | string {
  const { kind, note = '', expiresAt = null, limitScope = 'address' } = input;
  const isEveryone = kind === 'everyone';
  const label = isEveryone ? EVERYONE : (input.label ?? '').trim();
  if (label === '') {
    return `${CARRIERS[kind]} needs a label saying whose it is.`;
  }
  const addresses = checkAddresses(isEveryone ? [] : (input.addresses ?? []));
  if (typeof addresses === 'string') return addresses;
  if (kind === 'addresses' && addresses.length === 0) {
    return 'A rule of addresses needs a range or a host name.';
  }
  const routes = checkRoutes(input.routes);
  if (typeof routes === 'string') return routes;
  return {
    kind,
    label,
    addresses,
    routes,
    limitScope: isEveryone ? 'address' : limitScope,
    note: note.trim(),
    expiresAt: isEveryone ? null : expiresAt,
  };
}

/**
 * Read a token an operator wrote: its label trimmed, and required.
 * @param input - what the operator wrote
 * @returns the token, or the sentence that says what is wrong with it
 */
export function checkToken(input: AccessTokenInput): CheckedToken | string {
  const label = input.label.trim();
  if (label === '') return 'A token needs a name saying whose it is.';
  return { label, expiresAt: input.expiresAt ?? null };
}

/**
 * Read the text an operator wrote for a refused client.
 * @param input - what the operator wrote
 * @returns the text; null for a blank one
 */
export function checkRefusalMessage(input: AccessSettingsInput): string | null {
  const message = (input.refusalMessage ?? '').trim();
  return message === '' ? null : message;
}

function checkAddresses(addresses: readonly string[]): string[] | string {
  const checked = new Set<string>();
  for (const text of addresses) {
    const address = parseRange(text)?.cidr ?? parseHostName(text);
    if (address === undefined) {
      return `"${text}" is not an address, a range such as 192.0.2.0/24, nor a host name.`;
    }
    checked.add(address);
  }
  return [...checked];
}

/**
 * Read what a rule allows on each route: each route and each part once, the
 * one for every other route first, and each route before its parts.
 *
 * - Without a line for every other route, they are refused.
 * - That line always has a policy, `block` when none is written, and needs a
 *   token only when it says so.
 * - Another line leaves null what it takes from the line above, and is
 *   dropped when it takes everything.
 * @param routes - what the operator wrote
 * @returns them, or the sentence that says what is wrong with them
 */
function checkRoutes(routes: readonly RouteRuleInput[]): RouteRule[] | string {
  const checked = new Map<string, RouteRule>();
  const written = new Set<string>();
  for (const line of routes) {
    const { route, part: asked, limits = [] } = line;
    const part = asked || null;
    if (route === null && part !== null) {
      return `"${part}" is a part of a route: say of which one.`;
    }
    const key = routeKey(route, part);
    const name = key || 'every route';
    if (written.has(key)) return `${name} is there twice.`;
    written.add(key);
    const isEvery = route === null;
    const policy = line.policy ?? (isEvery ? 'block' : null);
    const needsToken = line.needsToken ?? (isEvery ? false : null);
    if (policy === null && needsToken === null) continue;
    const settled = policy === null ? [] : checkLimits(policy, limits, name);
    if (typeof settled === 'string') return settled;
    checked.set(key, { route, part, policy, limits: settled, needsToken });
  }
  const others = { route: null, part: null };
  const key = routeKey(others.route, others.part);
  if (!checked.has(key)) {
    checked.set(key, {
      ...others,
      policy: 'block',
      limits: [],
      needsToken: false,
    });
  }
  return [...checked.values()].toSorted(
    (a, b) =>
      (a.route ?? '').localeCompare(b.route ?? '') ||
      (a.part ?? '').localeCompare(b.part ?? ''),
  );
}

/**
 * Read the limits of a route: each one right, and one at most for each
 * window. They are kept for the `limit` policy alone, and required by it.
 * @param policy - the policy of the route
 * @param limits - what the operator wrote
 * @param route - what the route is called, for the sentences
 * @returns the limits, the shortest window first, or the sentence that says what is wrong with them
 */
function checkLimits(
  policy: AccessPolicy,
  limits: readonly RateLimit[],
  route: string,
): RateLimit[] | string {
  if (policy !== 'limit') return [];
  if (limits.length === 0) return `${route} is limited, but has no limit.`;
  const checked = new Map<number, RateLimit>();
  for (const { requests, windowMs } of limits) {
    if (!Number.isInteger(requests) || requests < 1) {
      return 'A limit counts at least one request.';
    }
    if (
      !Number.isInteger(windowMs) ||
      windowMs < 1000 ||
      windowMs > MAX_WINDOW_MS
    ) {
      return 'A limit window lasts from one second to 31 days.';
    }
    if (checked.has(windowMs)) return 'Two limits have the same window.';
    checked.set(windowMs, { requests, windowMs });
  }
  return [...checked.values()].toSorted((a, b) => a.windowMs - b.windowMs);
}
