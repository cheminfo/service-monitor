import { Button, Tag } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import type { AccessHost, AccessRuleView, RouteRule } from '../types.ts';

import { RuleWho } from './RuleWho.tsx';
import { POLICY_TAGS, usedOf } from './accessWords.ts';

/**
 * A rule, and the columns around it.
 */
export interface RuleRowsProps {
  rule: AccessRuleView;
  hosts: readonly AccessHost[];
  /**
   * The windows of the table's columns, in milliseconds.
   */
  windows: readonly number[];
  /**
   * The short name of a route.
   */
  nameOf: (route: string) => string;
  /**
   * The current instant, in unix milliseconds.
   */
  now: number;
  isSelected: boolean;
  onToggle: () => void;
  /**
   * @default undefined — the rule is read, not changed
   */
  onEdit?: (rule: AccessRuleView) => void;
  /**
   * @default undefined — the rule is read, not removed
   */
  onRemove?: (rule: AccessRuleView) => void;
}

/**
 * A rule: whose it is, a row of limits for each route it names, what it was
 * asked over the period, and the buttons that change it.
 * @param props - See {@link RuleRowsProps}.
 * @returns The rows, in a body of their own.
 */
export function RuleRows(props: RuleRowsProps) {
  const { rule, hosts, windows, nameOf, now, isSelected, onToggle } = props;
  const { onEdit, onRemove } = props;
  const { counts, routes, label, kind } = rule;
  const span = routes.length;
  return (
    <tbody
      data-testid="monitor-rule"
      data-selected={isSelected ? 'true' : undefined}
      className={isSelected ? 'monitor-row--selected' : undefined}
    >
      {routes.map((row, index) => (
        <tr key={row.route}>
          {index === 0 && (
            <td rowSpan={span} className="monitor-rule__who">
              <RuleWho
                rule={rule}
                hosts={hosts}
                now={now}
                isSelected={isSelected}
                onToggle={onToggle}
              />
            </td>
          )}
          <td className="monitor-nowrap" title={row.route ?? undefined}>
            {row.route === null
              ? span === 1
                ? 'Every route'
                : 'Other routes'
              : nameOf(row.route)}
          </td>
          <LimitCells rule={rule} row={row} windows={windows} />
          {index === 0 && (
            <>
              <td rowSpan={span} className="monitor-table__count">
                {formatInteger(counts.requests)}
              </td>
              <td
                rowSpan={span}
                className="monitor-table__count"
                title={`${formatInteger(counts.limited)} over a limit, ${formatInteger(counts.blocked)} refused outright`}
              >
                {formatInteger(counts.blocked + counts.limited)}
              </td>
              <td rowSpan={span} className="monitor-table__count">
                {formatInteger(counts.addresses)}
              </td>
              <td rowSpan={span} className="monitor-nowrap">
                {counts.lastAt === null
                  ? '—'
                  : formatRelativeTime(counts.lastAt)}
              </td>
              {onEdit !== undefined && (
                <td rowSpan={span} className="monitor-nowrap monitor-rule__do">
                  <Button
                    size="small"
                    variant="minimal"
                    icon="edit"
                    aria-label={`Change ${label}`}
                    onClick={() => onEdit(rule)}
                  />
                  {onRemove !== undefined && kind !== 'everyone' && (
                    <Button
                      size="small"
                      variant="minimal"
                      icon="trash"
                      intent="danger"
                      aria-label={`Remove ${label}`}
                      onClick={() => onRemove(rule)}
                    />
                  )}
                </td>
              )}
            </>
          )}
        </tr>
      ))}
    </tbody>
  );
}

/**
 * What a rule allows on a route, a cell for each window: the most requests,
 * after what is used of it when the rule's requests count together.
 * @param props - The rule, the route's row and the windows.
 * @param props.rule - The rule.
 * @param props.row - What it allows on the route.
 * @param props.windows - The windows of the columns.
 * @returns The cells; a single one for a policy without limits.
 */
function LimitCells(props: {
  rule: AccessRuleView;
  row: RouteRule;
  windows: readonly number[];
}) {
  const { rule, row, windows } = props;
  if (row.policy !== 'limit') {
    const { text, intent } = POLICY_TAGS[row.policy];
    return (
      <td colSpan={windows.length} className="monitor-rule__policy">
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
