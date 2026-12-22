import { Tag } from '@blueprintjs/core';
import { formatInteger } from 'react-cheminfo/core';

import type { AccessRuleView, RouteRule } from '../types.ts';

import { POLICY_TAGS, usedOf } from './accessWords.ts';

/**
 * What a rule allows on a route, a cell for each window: the most requests,
 * after what is used of it when the rule's requests count together.
 * @param props - The rule, the route's row and the windows.
 * @param props.rule - The rule.
 * @param props.row - The line whose policy decides on the route.
 * @param props.windows - The windows of the columns.
 * @returns The cells; a single one for a policy without limits.
 */
export function LimitCells(props: {
  rule: AccessRuleView;
  row: RouteRule;
  windows: readonly number[];
}) {
  const { rule, row, windows } = props;
  if (row.policy !== 'limit') {
    const { text, intent } = POLICY_TAGS[row.policy ?? 'block'];
    return (
      <td colSpan={windows.length}>
        <Tag minimal intent={intent}>
          {text}
        </Tag>
      </td>
    );
  }
  return windows.map((windowMs) => {
    const limit = row.limits.find((one) => one.windowMs === windowMs);
    const used = usedOf(rule, row, windowMs);
    return (
      <td
        key={windowMs}
        className="monitor-table__count monitor-nowrap"
        title={used > 0 ? `${formatInteger(used)} used now` : undefined}
      >
        {limit === undefined ? (
          <span className="monitor-faint">·</span>
        ) : (
          <>
            {used > 0 && (
              <span className="monitor-faint">{formatInteger(used)} / </span>
            )}
            {formatInteger(limit.requests)}
          </>
        )}
      </td>
    );
  });
}
