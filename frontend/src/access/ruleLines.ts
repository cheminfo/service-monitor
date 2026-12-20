import type { AccessRuleView, GuardedRoute, RouteRule } from '../types.ts';

import { closedParts, saidOf } from './accessWords.ts';

/**
 * What a line speaks of: a part of a route, a route, or everything else.
 */
type Place = Pick<RouteRule, 'route' | 'part'>;

/**
 * A line of a rule, as the table shows it.
 */
export interface RuleLine extends Place {
  /**
   * What the rule says there; undefined for a part it leaves closed, since it
   * needs a token.
   */
  said: RouteRule | undefined;
  /**
   * Whether only a token opens it.
   */
  needsToken: boolean;
}

/**
 * The lines of a rule, in the order they are tried: the first one that covers
 * a request decides.
 * @param rule - the rule
 * @param guarded - the routes the rules guard, and their parts
 * @returns what the rule says, and the parts it leaves closed
 */
export function linesOf(
  rule: Pick<AccessRuleView, 'kind' | 'routes'>,
  guarded: readonly GuardedRoute[],
): RuleLine[] {
  const lines: RuleLine[] = [];
  for (const said of rule.routes) {
    const { route, part, policy } = said;
    const isTokenPart = guarded.some(
      (one) => one.needsToken && one.route === route && one.part === part,
    );
    const needsToken =
      isTokenPart && policy === 'block' && rule.kind !== 'token';
    lines.push({ route, part, said, needsToken });
  }
  for (const { route, part } of closedParts(rule, guarded)) {
    lines.push({ route, part, said: undefined, needsToken: true });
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
 * The tokens of a rule, or those that open one of its lines.
 * @param rule - the rule
 * @param line - its line; undefined for every token usable from its addresses
 * @param rules - every rule
 * @returns the rules of the tokens, in the order of the list
 */
export function tokensOpening(
  rule: Pick<AccessRuleView, 'tokenIds'>,
  line: Place | undefined,
  rules: readonly AccessRuleView[],
): AccessRuleView[] {
  const tokens: AccessRuleView[] = [];
  for (const token of rules) {
    if (!rule.tokenIds.includes(token.id)) continue;
    const said = line && saidOf(token, line);
    const isOpening = said !== undefined && said.policy !== 'block';
    if (line === undefined || isOpening) tokens.push(token);
  }
  return tokens;
}

function nullLast(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b);
}
