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
} from './addressRange.ts';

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
   * The routes that need a token.
   */
  tokenRoutes: ReadonlySet<string>;
  hosts: AccessHost[];
  settings: AccessSettings;
}

/**
 * Every rule, ready to judge a request: the addresses parsed and ordered, the
 * most specific first.
 */
export class RuleSet {
  readonly tokens: Map<string, AccessRule>;
  readonly tokenRoutes: ReadonlySet<string>;
  readonly settings: AccessSettings;
  /**
   * The rule of whoever no other names.
   */
  readonly everyone: AccessRule;
  readonly #ranges: Array<{ rule: AccessRule; range: ParsedRange }>;
  readonly #tokenRanges = new Map<number, ParsedRange[]>();

  /**
   * Parse the rules.
   * @param rules - the rules
   */
  constructor(rules: Rules) {
    this.tokens = rules.tokens;
    this.tokenRoutes = rules.tokenRoutes;
    this.settings = rules.settings;
    const hosts = new Map<string, string[]>();
    for (const { host, addresses } of rules.hosts) hosts.set(host, addresses);
    const ranges: Array<{ rule: AccessRule; range: ParsedRange }> = [];
    let everyone: AccessRule | undefined;
    for (const rule of rules.rules) {
      if (rule.kind === 'everyone') everyone = rule;
      const parsed = rangesOf(rule.addresses, hosts);
      if (rule.kind === 'token') this.#tokenRanges.set(rule.id, parsed);
      if (rule.kind !== 'addresses') continue;
      for (const range of parsed) ranges.push({ rule, range });
    }
    if (everyone === undefined) throw new Error('no rule for everyone');
    this.everyone = everyone;
    this.#ranges = ranges.toSorted((a, b) => bySpecificity(a.range, b.range));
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
 * What a rule allows on a route that needs a token: a rule for addresses or
 * for everyone covers it only when it names it.
 * @param rule - the rule
 * @param route - the route as declared
 * @returns what it says of the route; undefined when it does not cover it
 */
export function tokenRouteRuleOf(
  rule: AccessRule,
  route: string,
): RouteRule | undefined {
  const said = routeRuleOf(rule, route);
  return rule.kind === 'token' || said?.route === route ? said : undefined;
}

/**
 * What a rule allows on a route.
 * @param rule - the rule
 * @param route - the route as declared; null for none in particular
 * @returns what it says of the route, else of every other route; undefined when it does not cover it
 */
export function routeRuleOf(
  rule: AccessRule,
  route: string | null,
): RouteRule | undefined {
  let others: RouteRule | undefined;
  for (const one of rule.routes) {
    if (one.route === route) return one;
    if (one.route === null) others = one;
  }
  return others;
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
