import { Tag } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { AccessRuleView, RouteRule } from '../types.ts';

import { NEEDS_TOKEN, POLICY_TAGS, usedOf } from './accessWords.ts';

/**
 * What a rule allows on a route, a cell for each window: the most requests,
 * after what is used of it when the rule's requests count together.
 * @param props - The rule, the route's row and the windows.
 * @param props.rule - The rule.
 * @param props.row - What it allows on the route; undefined for a part that follows its route, with a token.
 * @param props.windows - The windows of the columns.
 * @param props.children - What stands beside the tag of a policy without limits.
 * @returns The cells; a single one for a policy without limits.
 */
export function LimitCells(props: {
  rule: AccessRuleView;
  row: RouteRule | undefined;
  windows: readonly number[];
  children: ReactNode;
}) {
  const { rule, row, windows, children } = props;
  if (row?.policy !== 'limit') {
    const { text, intent } =
      row === undefined ? NEEDS_TOKEN : POLICY_TAGS[row.policy];
    const words = row?.tokenOnly ? `${text} with a token` : text;
    return (
      <td colSpan={windows.length}>
        <div className="monitor-rule__policy">
          <Tag minimal intent={intent}>
            {words}
          </Tag>
          {children}
        </div>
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
