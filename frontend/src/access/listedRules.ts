import type { AccessRuleView } from '../types.ts';

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Lists the rules in the order the table shows them.
 *
 * - The tokens are left out: they stand under their rule.
 * - Everyone comes first, then the other rules by name.
 * - Disabling or changing a rule never moves it, unless its name changes.
 * @param rules - The rules, in any order.
 * @returns The rules to show.
 */
export function listedRules(
  rules: readonly AccessRuleView[],
): AccessRuleView[] {
  const listed: AccessRuleView[] = [];
  for (const rule of rules) if (rule.kind !== 'token') listed.push(rule);
  return listed.toSorted(byName);
}

function byName(a: AccessRuleView, b: AccessRuleView): number {
  const isEveryone =
    Number(b.kind === 'everyone') - Number(a.kind === 'everyone');
  if (isEveryone !== 0) return isEveryone;
  return collator.compare(a.label, b.label) || a.id - b.id;
}
