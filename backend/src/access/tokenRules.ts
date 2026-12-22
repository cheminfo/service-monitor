import type { AccessRule } from '../types.ts';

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
 * A token as it judges a request: from its rule's addresses, by its rule's
 * lines.
 *
 * - It follows its rule: a rule changed changes its tokens at once.
 * - Its own end and its own switch are kept; its rule's are checked apart.
 * - It has no line of its own: its rule's decide.
 * @param row - the token's row
 * @param parent - its rule
 * @returns the token's rule
 */
export function tokenRuleOf(row: RuleRow, parent: AccessRule): AccessRule {
  return {
    ...ruleOf(row),
    addresses: parent.addresses,
    limitScope: parent.limitScope,
    routes: [],
  };
}
