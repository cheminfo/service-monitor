import { Button } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import type {
  AccessHost,
  AccessRuleView,
  GuardedRoute,
  RouteRule,
} from '../types.ts';

import { LimitCells } from './LimitCells.tsx';
import { LineTokens } from './LineTokens.tsx';
import { RuleWho } from './RuleWho.tsx';
import type { EditedRule } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';
import type { RuleLine } from './ruleLines.ts';
import { linesOf, tokensOpening } from './ruleLines.ts';

/**
 * A rule, and the columns around it.
 */
export interface RuleRowsProps {
  rule: AccessRuleView;
  /**
   * Every rule, to find the tokens that open a line.
   */
  rules: readonly AccessRuleView[];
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
   * The routes the rules guard, and their parts.
   */
  guarded: readonly GuardedRoute[];
  /**
   * Whether the table has a column for the parts.
   */
  hasParts: boolean;
  /**
   * The current instant, in unix milliseconds.
   */
  now: number;
  isSelected: boolean;
  onToggle: () => void;
  /**
   * Chart the requests of another rule.
   */
  onSelect: (id: number) => void;
  /**
   * Open the rule to change it, or start a token for one of its lines.
   * @default undefined — the rule is read, not changed
   */
  onEdit?: (edited: EditedRule) => void;
  /**
   * @default undefined — the rule is read, not removed
   */
  onRemove?: (rule: AccessRuleView) => void;
}

/**
 * A rule: whose it is, a row for each route and each part it names and each
 * part it leaves closed, in the order they are tried, what it was asked over
 * the period, and the buttons that change it. Its tokens stand on the lines
 * they open, or under its name when no line needs one.
 * @param props - See {@link RuleRowsProps}.
 * @returns The rows, in a body of their own.
 */
export function RuleRows(props: RuleRowsProps) {
  const { rule, hosts, windows, nameOf, now, isSelected, onToggle } = props;
  const { onEdit, onRemove, guarded, hasParts, rules, onSelect } = props;
  const { counts, label, kind, addresses } = rule;
  const lines = linesOf(rule, guarded);
  const span = lines.length;
  const hasTokenLine = lines.some((line) => line.needsToken);
  const tokensOf = (line?: RuleLine) => {
    const { route = null, part = null } = line ?? {};
    const name = rowName({ route: route && nameOf(route), part });
    const routes: RouteRule[] = [{ route, part, policy: 'limit', limits: [] }];
    return (
      <LineTokens
        tokens={tokensOpening(rule, line, rules)}
        name={line === undefined ? label : `${name}, from ${label}`}
        onSelect={onSelect}
        onCreate={
          onEdit && (() => onEdit({ kind: 'token', addresses, routes }))
        }
      />
    );
  };
  return (
    <tbody
      data-testid="monitor-rule"
      data-selected={isSelected ? 'true' : undefined}
      className={isSelected ? 'monitor-row--selected' : undefined}
    >
      {lines.map((line, index) => (
        <tr key={rowName(line)}>
          {index === 0 && (
            <td rowSpan={span} className="monitor-rule__who">
              <RuleWho
                rule={rule}
                hosts={hosts}
                now={now}
                isSelected={isSelected}
                onToggle={onToggle}
              >
                {kind !== 'token' && !hasTokenLine && (
                  <div className="monitor-rule__tokens">{tokensOf()}</div>
                )}
              </RuleWho>
            </td>
          )}
          <td className="monitor-nowrap" title={line.route ?? undefined}>
            {line.route === null
              ? span === 1
                ? 'Every route'
                : 'Everything else'
              : nameOf(line.route)}
          </td>
          {hasParts && (
            <td className="monitor-nowrap">
              {line.part ?? <span className="monitor-faint">any</span>}
            </td>
          )}
          <LimitCells rule={rule} row={line.said} windows={windows}>
            {line.needsToken && tokensOf(line)}
          </LimitCells>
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
