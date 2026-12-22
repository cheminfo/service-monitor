import type {
  AccessHost,
  AccessPolicy,
  AccessRule,
  AccessSettings,
  RateLimit,
  RouteRule,
} from '../types.ts';

import type { ParsedRange, parseAddress } from './addressRange.ts';
import {
  bySpecificity,
  hostRange,
  parseRange,
  rangeHolds,
} from './addressRange.ts';

/**
 * Why a token is refused from an address.
 */
export type TokenProblem = 'unknown' | 'ended' | 'disabled' | 'otherAddress';

/**
 * Every rule, as they were read together.
 */
export interface Rules {
  rules: AccessRule[];
  /**
   * The rules of the tokens, by their hash.
   */
  tokens: Map<string, AccessRule>;
  hosts: AccessHost[];
  settings: AccessSettings;
}

/**
 * Every rule, ready to judge a request: the addresses parsed and ordered, the
 * most specific first.
 */
export class RuleSet {
  readonly tokens: Map<string, AccessRule>;
  readonly settings: AccessSettings;
  /**
   * The rule of whoever no other names.
   */
  readonly everyone: AccessRule;
  /**
   * Every rule, in the order they are tried: the tokens', the addresses', the
   * most specific range first, then everyone's. A rule of several ranges
   * stands where its most specific one does.
   */
  readonly ordered: readonly AccessRule[];
  readonly #ranges: Array<{ rule: AccessRule; range: ParsedRange }>;
  readonly #tokenRanges = new Map<number, ParsedRange[]>();
  readonly #byId = new Map<number, AccessRule>();

  /**
   * Parse the rules.
   * @param rules - the rules
   */
  constructor(rules: Rules) {
    this.tokens = rules.tokens;
    this.settings = rules.settings;
    const hosts = new Map<string, string[]>();
    for (const { host, addresses } of rules.hosts) hosts.set(host, addresses);
    const ranges: Array<{ rule: AccessRule; range: ParsedRange }> = [];
    const tokens: AccessRule[] = [];
    const named: AccessRule[] = [];
    let everyone: AccessRule | undefined;
    for (const rule of rules.rules) {
      this.#byId.set(rule.id, rule);
      if (rule.kind === 'everyone') everyone = rule;
      const parsed = rangesOf(rule.addresses, hosts);
      if (rule.kind === 'token') {
        this.#tokenRanges.set(rule.id, parsed);
        tokens.push(rule);
      }
      if (rule.kind !== 'addresses' || rule.disabled) continue;
      named.push(rule);
      for (const range of parsed) ranges.push({ rule, range });
    }
    if (everyone === undefined) throw new Error('no rule for everyone');
    this.everyone = everyone;
    this.#ranges = ranges.toSorted((a, b) => bySpecificity(a.range, b.range));
    const addresses = new Set<AccessRule>();
    for (const { rule } of this.#ranges) addresses.add(rule);
    // A rule whose host names were not found yet has no range.
    for (const rule of named) addresses.add(rule);
    const disabled: AccessRule[] = [];
    for (const rule of rules.rules) {
      if (rule.kind === 'addresses' && rule.disabled) disabled.push(rule);
    }
    this.ordered = [...tokens, ...addresses, ...disabled, everyone];
  }

  /**
   * The rule a token belongs to.
   * @param token - the token's rule
   * @returns it; undefined when it is not known
   */
  parentOf(token: AccessRule): AccessRule | undefined {
    return this.#byId.get(token.parentId ?? -1);
  }

  /**
   * The rules naming an address that have not ended, the most specific first.
   * @param address - the address, from `parseAddress`
   * @param now - the current instant, in unix milliseconds
   * @returns them, each once
   */
  namedBy(address: ReturnType<typeof parseAddress>, now: number) {
    const rules = new Set<AccessRule>();
    if (address === undefined) return rules;
    for (const { rule, range } of this.#ranges) {
      if (hasEnded(rule, now)) continue;
      if (rangeHolds(address, range)) rules.add(rule);
    }
    return rules;
  }

  /**
   * Why a token is refused from an address, whatever the request asks.
   *
   * - It, or its rule, has ended or is disabled.
   * - The address is not one of its rule's.
   * @param token - the token's rule; undefined for a token not known
   * @param address - the address, from `parseAddress`
   * @param now - the current instant, in unix milliseconds
   * @returns the reason; undefined when it is accepted
   */
  tokenProblem(
    token: AccessRule | undefined,
    address: ReturnType<typeof parseAddress>,
    now: number,
  ): TokenProblem | undefined {
    if (token === undefined) return 'unknown';
    const parent = this.parentOf(token);
    if (parent === undefined) return 'unknown';
    if (hasEnded(token, now) || hasEnded(parent, now)) return 'ended';
    if (token.disabled || parent.disabled) return 'disabled';
    if (!this.takesFrom(token, address)) return 'otherAddress';
    return undefined;
  }

  /**
   * Whether a token may be used from an address.
   * @param rule - the token's rule
   * @param address - the address, from `parseAddress`
   * @returns whether the rule names any address, or this one
   */
  takesFrom(
    rule: AccessRule,
    address: ReturnType<typeof parseAddress>,
  ): boolean {
    if (rule.addresses.length === 0) return true;
    if (address === undefined) return false;
    for (const range of this.#tokenRanges.get(rule.id) ?? []) {
      if (rangeHolds(address, range)) return true;
    }
    return false;
  }
}

/**
 * Whether a rule has ended.
 * @param rule - the rule
 * @param now - the current instant, in unix milliseconds
 * @returns whether it has
 */
export function hasEnded(rule: AccessRule, now: number): boolean {
  return rule.expiresAt !== null && rule.expiresAt <= now;
}

/**
 * What a rule says of a route or of a part of it, each column read from the
 * nearest line that says it.
 */
export interface ResolvedLine {
  policy: AccessPolicy;
  limits: RateLimit[];
  /**
   * The part whose line gives the policy, its requests then being counted
   * alone; null when the line of the route, or of every route, gives it.
   */
  part: string | null;
  /**
   * Whether only the holders of a token of the rule are served.
   */
  needsToken: boolean;
}

/**
 * What a rule allows on a part of a route. A line follows the one it is
 * under for what it leaves null.
 *
 * - The policy and its limits come from the line of the part, else of the
 *   route, else of every other route: the first that has a policy.
 * - Whether a token is needed comes from the first of them that says so.
 * @param rule - the rule
 * @param route - the route as declared; null for none in particular
 * @param part - the part of the route; null for none
 * @returns what it says; undefined for a rule without lines, as a token's
 */
export function lineOf(
  rule: Pick<AccessRule, 'routes'>,
  route: string | null,
  part: string | null,
): ResolvedLine | undefined {
  let ofPart: RouteRule | undefined;
  let ofRoute: RouteRule | undefined;
  let ofOthers: RouteRule | undefined;
  for (const one of rule.routes) {
    if (one.route === null) ofOthers = one;
    else if (one.route !== route) continue;
    else if (one.part === null) ofRoute = one;
    else if (one.part === part) ofPart = one;
  }
  let said: RouteRule | undefined;
  let policy: AccessPolicy | undefined;
  let needsToken: boolean | null = null;
  for (const line of [ofPart, ofRoute, ofOthers]) {
    if (line === undefined) continue;
    if (policy === undefined && line.policy !== null) {
      said = line;
      policy = line.policy;
    }
    needsToken ??= line.needsToken;
  }
  if (said === undefined || policy === undefined) return undefined;
  const { limits, part: namedPart } = said;
  return { policy, limits, part: namedPart, needsToken: needsToken ?? false };
}

function rangesOf(
  addresses: readonly string[],
  hosts: ReadonlyMap<string, string[]>,
): ParsedRange[] {
  const ranges: ParsedRange[] = [];
  for (const address of addresses) {
    const range = parseRange(address);
    if (range !== undefined) {
      ranges.push(range);
      continue;
    }
    for (const resolved of hosts.get(address) ?? []) {
      const single = hostRange(resolved);
      if (single !== undefined) ranges.push(single);
    }
  }
  return ranges;
}
