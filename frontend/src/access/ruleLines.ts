import type { AccessRuleView, GuardedRoute, RouteRule } from '../types.ts';

import { resolvedOf } from './accessWords.ts';

/**
 * What a line speaks of: a part of a route, a route, or everything else.
 */
type Place = Pick<RouteRule, 'route' | 'part'>;

/**
 * A line of a rule, as the table shows it.
 */
export interface RuleLine extends Place {
  /**
   * What decides there: the line itself, or the one above it follows when it
   * only says whether a token is needed.
   */
  said: RouteRule;
  /**
   * Whether it serves only the holders of a token.
   */
  needsToken: boolean;
}

/**
 * The lines of a rule, in the order they are tried: the first one that covers
 * a request decides. The one that refuses every other route is left out when
 * the rule names them all.
 * @param rule - the rule
 * @param guarded - the routes the rules guard, and their parts
 * @returns what the rule says
 */
export function linesOf(
  rule: Pick<AccessRuleView, 'routes'>,
  guarded: readonly GuardedRoute[],
): RuleLine[] {
  const lines: RuleLine[] = [];
  const isWhole = namesEveryRoute(rule, guarded);
  for (const line of rule.routes) {
    const { route, part, policy } = line;
    const { said, needsToken } = resolvedOf(rule, line);
    if (said === undefined) continue;
    const isUnused = route === null && policy === 'block' && !needsToken;
    if (isUnused && isWhole) continue;
    // A token would not open a line that refuses.
    const isOpen = said.policy !== 'block';
    lines.push({ route, part, said, needsToken: needsToken && isOpen });
  }
  return lines.toSorted(byTrial);
}

/**
 * Order lines as they are tried: each part before its route, and every other
 * route last.
 * @param a - a line
 * @param b - another
 * @returns their order
 */
export function byTrial(a: Place, b: Place): number {
  return nullLast(a.route, b.route) || nullLast(a.part, b.part);
}

/**
 * The tokens of a rule.
 * @param rule - the rule
 * @param rules - every rule, the tokens included
 * @returns the rules of its tokens, in the order of the list
 */
export function tokensOf(
  rule: Pick<AccessRuleView, 'id'>,
  rules: readonly AccessRuleView[],
): AccessRuleView[] {
  const tokens: AccessRuleView[] = [];
  for (const token of rules) {
    if (token.kind === 'token' && token.parentId === rule.id) {
      tokens.push(token);
    }
  }
  return tokens;
}

/**
 * Whether a line of a rule serves only the holders of a token, and serves
 * them something.
 * @param rule - the rule
 * @returns whether one does
 */
export function needsAnyToken(rule: Pick<AccessRuleView, 'routes'>): boolean {
  for (const line of rule.routes) {
    const { said, needsToken } = resolvedOf(rule, line);
    if (needsToken && said !== undefined && said.policy !== 'block') {
      return true;
    }
  }
  return false;
}

function nullLast(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b);
}

function namesEveryRoute(
  rule: Pick<AccessRuleView, 'routes'>,
  guarded: readonly GuardedRoute[],
): boolean {
  const named = new Set<string | null>();
  for (const { route, part, policy } of rule.routes) {
    if (part === null && policy !== null) named.add(route);
  }
  for (const { route } of guarded) if (!named.has(route)) return false;
  return guarded.length > 0;
}
