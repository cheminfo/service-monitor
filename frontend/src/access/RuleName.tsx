import type { AccessRule } from '../types.ts';

/**
 * Whose rule names an address.
 * @param props - The rule's id, and the rules.
 * @param props.ruleId - The rule's id, or null when only everyone's applies.
 * @param props.rules - Every rule.
 * @returns Its label.
 */
export function RuleName(props: {
  ruleId: number | null;
  rules: readonly AccessRule[];
}) {
  const { ruleId, rules } = props;
  if (ruleId === null) return <span className="monitor-faint">Everyone</span>;
  return rules.find((rule) => rule.id === ruleId)?.label ?? `#${ruleId}`;
}
