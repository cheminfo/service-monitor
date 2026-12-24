import { formatInteger } from 'react-cheminfo/core';

import { spellInterval } from '../jobs/jobWords.ts';
import type {
  AccessRuleView,
  GuardedRoute,
  RateLimit,
  RouteRule,
} from '../types.ts';

import { listedRules } from './listedRules.ts';
import { rowName } from './ruleDraft.ts';
import type { RuleLine } from './ruleLines.ts';
import { linesOf, tokensOf } from './ruleLines.ts';

/**
 * A request, before a rule decides on it: the root of the tree.
 */
export interface RequestNode {
  kind: 'request';
  key: string;
  /**
   * The requests every rule was asked over the period.
   */
  requests: number;
  children: RuleNode[];
}

/**
 * A rule, and the lines it says.
 */
export interface RuleNode {
  kind: 'rule';
  key: string;
  rule: AccessRuleView;
  /**
   * How many tokens the rule has.
   */
  tokens: number;
  children: LineNode[];
}

/**
 * A line of a rule: a route, or a part of one, or everything else.
 */
export interface LineNode {
  kind: 'line';
  key: string;
  rule: AccessRuleView;
  line: RuleLine;
  /**
   * The route in words: its short name, `Every route` or `Everything else`.
   */
  place: string;
  children: [OutcomeNode];
}

/**
 * What a line gives: unlimited, its limits, or a refusal.
 */
export interface OutcomeNode {
  kind: 'outcome';
  key: string;
  rule: AccessRuleView;
  said: RouteRule;
}

export type RulesTreeNode = RequestNode | RuleNode | LineNode | OutcomeNode;

/**
 * Builds the tree of the rules: a request, then each rule, then each of its
 * lines, then what that line gives.
 *
 * - The rules are in the order of the table: Everyone first, then by name.
 * - The lines are in the order they are tried.
 * - The tokens are counted on their rule, not drawn.
 * @param rules - Every rule, the tokens included.
 * @param guarded - The routes the rules guard, and their parts.
 * @param nameOf - The short name of a route.
 * @returns The root of the tree.
 */
export function rulesTree(
  rules: readonly AccessRuleView[],
  guarded: readonly GuardedRoute[],
  nameOf: (route: string) => string,
): RequestNode {
  const children: RuleNode[] = [];
  let requests = 0;
  for (const rule of listedRules(rules)) {
    requests += rule.counts.requests;
    const lines = linesOf(rule, guarded);
    const lineNodes: LineNode[] = [];
    for (const line of lines) {
      const key = `${rule.id} ${rowName(line)}`;
      lineNodes.push({
        kind: 'line',
        key: `line ${key}`,
        rule,
        line,
        place: placeOf(line, lines.length, nameOf),
        children: [
          { kind: 'outcome', key: `outcome ${key}`, rule, said: line.said },
        ],
      });
    }
    children.push({
      kind: 'rule',
      key: `rule ${rule.id}`,
      rule,
      tokens: tokensOf(rule, rules).length,
      children: lineNodes,
    });
  }
  return { kind: 'request', key: 'request', requests, children };
}

/**
 * The limits of a line, the shortest window first.
 * @param limits - The limits.
 * @returns e.g. `5 / 5 min · 20 / 24 h`.
 */
export function limitsWords(limits: readonly RateLimit[]): string {
  const sorted = limits.toSorted((a, b) => a.windowMs - b.windowMs);
  const words: string[] = [];
  for (const { requests, windowMs } of sorted) {
    words.push(`${formatInteger(requests)} / ${spellInterval(windowMs)}`);
  }
  return words.join(' · ');
}

/**
 * Whether a rule decides nothing now: disabled, or ended.
 * @param rule - The rule.
 * @param now - The current instant, in unix milliseconds.
 * @returns Whether it is off.
 */
export function isOff(
  rule: Pick<AccessRuleView, 'disabled' | 'expiresAt'>,
  now: number,
): boolean {
  return rule.disabled || (rule.expiresAt !== null && rule.expiresAt <= now);
}

function placeOf(
  line: RuleLine,
  count: number,
  nameOf: (route: string) => string,
): string {
  if (line.route !== null) return nameOf(line.route);
  return count === 1 ? 'Every route' : 'Everything else';
}
