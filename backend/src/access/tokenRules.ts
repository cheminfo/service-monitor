import type { AccessRule, RouteRule } from '../types.ts';

import type { RuleRow } from './accessStatements.ts';
import { ruleOf } from './accessStatements.ts';

/**
 * A token as it is kept: itself, to be copied again, the hash it is looked up
 * by, and its last characters.
 */
export interface TokenSecret {
  token: string;
  hash: string;
  hint: string;
}

/**
 * Every row as a rule, a token's read from its rule.
 * @param rows - the rows, everyone's first and the tokens' last, so a rule is read before its tokens
 * @returns them, each with its token's hash
 */
export function readRules(
  rows: readonly RuleRow[],
): Array<{ rule: AccessRule; hash: string | null }> {
  const read: Array<{ rule: AccessRule; hash: string | null }> = [];
  const parents = new Map<number, AccessRule>();
  for (const row of rows) {
    const parent =
      row.parentId === null ? undefined : parents.get(row.parentId);
    const rule = parent === undefined ? ruleOf(row) : tokenRuleOf(row, parent);
    if (row.parentId === null) parents.set(rule.id, rule);
    read.push({ rule, hash: row.hash });
  }
  return read;
}

/**
 * Why a rule cannot have a token for a line.
 * @param parent - the rule
 * @param route - the route of the line
 * @param part - its part
 * @param needsToken - whether a part of a route needs a token
 * @returns the sentence; undefined when it can
 */
export function lineProblem(
  parent: AccessRule,
  route: string,
  part: string,
  needsToken: (route: string, part: string) => boolean,
): string | undefined {
  if (!needsToken(route, part)) {
    return `${route} with ${part} does not need a token.`;
  }
  if ((openedBy(parent, route, part)?.policy ?? 'block') === 'block') {
    return `"${parent.label}" allows nothing else on ${route}, so a token would open nothing: say what it allows there first.`;
  }
  return undefined;
}

/**
 * A token as it judges a request: it opens its line with its rule's
 * addresses, way of counting and limits.
 *
 * - It follows its rule: a rule changed changes its tokens at once.
 * - Its own end and its own switch are kept; its rule's are checked apart.
 * @param row - the token's row
 * @param parent - its rule
 * @returns the token's rule
 */
export function tokenRuleOf(row: RuleRow, parent: AccessRule): AccessRule {
  const route = row.route ?? '';
  const part = row.part ?? '';
  const said = openedBy(parent, route, part);
  return {
    ...ruleOf(row),
    addresses: parent.addresses,
    limitScope: parent.limitScope,
    routes: [
      {
        route,
        part,
        policy: said?.policy ?? 'block',
        limits: said?.limits ?? [],
      },
    ],
  };
}

/**
 * What a rule allows a token holder on a part that needs a token.
 *
 * - Its line for the part, for token holders only or not. One that refuses the
 *   part only says that it needs a token, so it is skipped.
 * - Else its line for the route, else for every route.
 * @param rule - the rule
 * @param route - the route as declared
 * @param part - the part
 * @returns the line; undefined when the rule says nothing of the route
 */
export function openedBy(
  rule: Pick<AccessRule, 'routes'>,
  route: string | null,
  part: string | null,
): RouteRule | undefined {
  let ofRoute: RouteRule | undefined;
  let ofOthers: RouteRule | undefined;
  for (const one of rule.routes) {
    if (one.route === null) ofOthers = one;
    else if (one.route !== route) continue;
    else if (one.part === null) ofRoute = one;
    else if (one.part === part && one.policy !== 'block') return one;
  }
  return ofRoute ?? ofOthers;
}
