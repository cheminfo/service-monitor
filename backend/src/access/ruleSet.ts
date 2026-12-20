import type {
  AccessHost,
  AccessRule,
  AccessSettings,
  RouteRule,
} from '../types.ts';

import type { ParsedRange, parseAddress } from './addressRange.ts';
import {
  bySpecificity,
  hostRange,
  parseRange,
  rangeHolds,
  rangesMeet,
} from './addressRange.ts';
import { routeKey } from './guardedParts.ts';

/**
 * Every rule, as they were read together.
 */
export interface Rules {
  rules: AccessRule[];
  /**
   * The rules of the tokens, by their hash.
   */
  tokens: Map<string, AccessRule>;
  /**
   * The parts that need a token, each with its route, by `routeKey`.
   */
  tokenParts: ReadonlySet<string>;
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
  readonly #tokenParts: ReadonlySet<string>;
  readonly #ranges: Array<{ rule: AccessRule; range: ParsedRange }>;
  readonly #tokenRanges = new Map<number, ParsedRange[]>();

  /**
   * Parse the rules.
   * @param rules - the rules
   */
  constructor(rules: Rules) {
    this.tokens = rules.tokens;
    this.#tokenParts = rules.tokenParts;
    this.settings = rules.settings;
    const hosts = new Map<string, string[]>();
    for (const { host, addresses } of rules.hosts) hosts.set(host, addresses);
    const ranges: Array<{ rule: AccessRule; range: ParsedRange }> = [];
    const tokens: AccessRule[] = [];
    const named: AccessRule[] = [];
    let everyone: AccessRule | undefined;
    for (const rule of rules.rules) {
      if (rule.kind === 'everyone') everyone = rule;
      const parsed = rangesOf(rule.addresses, hosts);
      if (rule.kind === 'token') {
        this.#tokenRanges.set(rule.id, parsed);
        tokens.push(rule);
      }
      if (rule.kind !== 'addresses') continue;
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
    this.ordered = [...tokens, ...addresses, everyone];
  }

  /**
   * Whether a part of a route needs a token.
   * @param route - the route as declared; null for none in particular
   * @param part - the part; null for the route itself, which never does
   * @returns whether it does
   */
  needsToken(route: string | null, part: string | null): boolean {
    return part !== null && this.#tokenParts.has(routeKey(route, part));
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
   * The tokens that may be used from an address a rule names, and have not
   * ended.
   * @param rule - the rule
   * @param now - the current instant, in unix milliseconds
   * @returns the ids of their rules, by label; none for the rule of a token
   */
  tokensFrom(rule: AccessRule, now: number): number[] {
    const ids: number[] = [];
    if (rule.kind === 'token') return ids;
    for (const token of this.tokens.values()) {
      if (hasEnded(token, now)) continue;
      const isAnywhere =
        rule.kind === 'everyone' || token.addresses.length === 0;
      if (isAnywhere || this.#meets(rule, token)) ids.push(token.id);
    }
    return ids;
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

  #meets(named: AccessRule, token: AccessRule): boolean {
    const tokenRanges = this.#tokenRanges.get(token.id) ?? [];
    for (const { rule, range } of this.#ranges) {
      if (rule.id !== named.id) continue;
      if (tokenRanges.some((one) => rangesMeet(one, range))) return true;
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
 * What a rule allows on a part that needs a token: a rule for addresses or for
 * everyone covers it only when it names it.
 * @param rule - the rule
 * @param route - the route as declared
 * @param part - the part of the route
 * @returns what it says of the part; undefined when it does not cover it
 */
export function tokenPartRuleOf(
  rule: AccessRule,
  route: string | null,
  part: string | null,
): RouteRule | undefined {
  const said = routeRuleOf(rule, route, part);
  return rule.kind === 'token' || said?.part === part ? said : undefined;
}

/**
 * What a rule allows on a part of a route: what it says of the part, else of
 * the route, else of every other route.
 * @param rule - the rule
 * @param route - the route as declared; null for none in particular
 * @param part - the part of the route; null for none
 * @returns what it says; undefined when it does not cover it
 */
export function routeRuleOf(
  rule: AccessRule,
  route: string | null,
  part: string | null,
): RouteRule | undefined {
  let ofRoute: RouteRule | undefined;
  let ofOthers: RouteRule | undefined;
  for (const one of rule.routes) {
    if (one.route === null) ofOthers = one;
    else if (one.route !== route) continue;
    else if (one.part === null) ofRoute = one;
    else if (one.part === part) return one;
  }
  return ofRoute ?? ofOthers;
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
