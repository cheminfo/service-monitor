import type { AccessRuleView, GuardedRoute, RouteRule } from '../types.ts';

import { closedParts } from './accessWords.ts';

/**
 * What a line speaks of: a part of a route, a route, or everything else.
 */
type Place = Pick<RouteRule, 'route' | 'part'>;

/**
 * A line of a rule, as the table shows it.
 */
export interface RuleLine extends Place {
  /**
   * What the rule says there; undefined for a part that follows its route,
   * for whoever has a token.
   */
  said: RouteRule | undefined;
  /**
   * Whether only a token opens it.
   */
  needsToken: boolean;
}

/**
 * A line of a rule that needs a token, as a token is created for it.
 */
export interface TokenLine {
  rule: Pick<AccessRuleView, 'id' | 'label'>;
  route: string;
  part: string;
  /**
   * What the line is called: `carbon nn`.
   */
  name: string;
}

/**
 * The lines of a rule, in the order they are tried: the first one that covers
 * a request decides. The one that refuses every other route is left out when
 * the rule names them all.
 * @param rule - the rule
 * @param guarded - the routes the rules guard, and their parts
 * @returns what the rule says, and the parts it leaves closed
 */
export function linesOf(
  rule: Pick<AccessRuleView, 'kind' | 'routes'>,
  guarded: readonly GuardedRoute[],
): RuleLine[] {
  const lines: RuleLine[] = [];
  const isWhole = namesEveryRoute(rule, guarded);
  for (const said of rule.routes) {
    const { route, part, policy, tokenOnly = false } = said;
    if (route === null && policy === 'block' && isWhole) continue;
    const isTokenPart = guarded.some(
      (one) => one.needsToken && one.route === route && one.part === part,
    );
    const isClosed = isTokenPart && policy === 'block';
    lines.push({
      route,
      part,
      said: isClosed ? undefined : said,
      needsToken: isClosed || (isTokenPart && tokenOnly),
    });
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
 * The tokens made for a line of a rule.
 * @param rule - the rule
 * @param line - its line
 * @param rules - every rule, the tokens included
 * @returns the rules of the tokens, in the order of the list
 */
export function tokensOf(
  rule: Pick<AccessRuleView, 'id'>,
  line: Place,
  rules: readonly AccessRuleView[],
): AccessRuleView[] {
  const tokens: AccessRuleView[] = [];
  for (const token of rules) {
    const [opened] = token.routes;
    if (token.parentId !== rule.id || opened === undefined) continue;
    if (opened.route === line.route && opened.part === line.part) {
      tokens.push(token);
    }
  }
  return tokens;
}

/**
 * Whether a token for a part that needs one would open it: the rule allows
 * something there, through its line for the part, its route or every route.
 * A line for the part that refuses it only says that it needs a token.
 * @param rule - the rule
 * @param line - the part and its route
 * @returns whether it would
 */
export function opensToToken(
  rule: Pick<AccessRuleView, 'routes'>,
  line: Place,
): boolean {
  let said: RouteRule | undefined;
  // The rule holds its lines the widest first.
  for (const one of rule.routes) {
    if (one.route !== null && one.route !== line.route) continue;
    const isOtherPart = one.part !== null && one.part !== line.part;
    if (isOtherPart || (one.part !== null && one.policy === 'block')) continue;
    said = one;
  }
  return said !== undefined && said.policy !== 'block';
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
  for (const { route, part } of rule.routes) {
    if (part === null) named.add(route);
  }
  for (const { route } of guarded) if (!named.has(route)) return false;
  return guarded.length > 0;
}
