import { Button, Icon, Switch } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import type { AccessHost, AccessRuleView, GuardedRoute } from '../types.ts';

import { LimitCells } from './LimitCells.tsx';
import { RuleTokens } from './RuleTokens.tsx';
import { RuleWho } from './RuleWho.tsx';
import type { EditedRule } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';
import { linesOf, needsAnyToken, tokensOf } from './ruleLines.ts';

/**
 * A rule, and the columns around it.
 */
export interface RuleRowsProps {
  rule: AccessRuleView;
  /**
   * Every rule, to find its tokens.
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
   * Chart the requests of another rule, or of a token.
   */
  onSelect: (id: number) => void;
  /**
   * Open the rule to change it.
   * @default undefined — the rule is read, not changed
   */
  onEdit?: (edited: EditedRule) => void;
  /**
   * Start a token for the rule.
   * @default undefined — the rule is read, not changed
   */
  onCreateToken?: (rule: AccessRuleView) => void;
  /**
   * Read one of its tokens from the server, to copy it.
   * @default undefined — none can be copied
   */
  onReadToken?: (token: AccessRuleView) => Promise<string>;
  /**
   * Disable the rule or one of its tokens, or enable it again.
   * @default undefined — the rule is read, not changed
   */
  onDisable?: (rule: AccessRuleView, disabled: boolean) => void;
  /**
   * Remove the rule or one of its tokens.
   * @default undefined — the rule is read, not removed
   */
  onRemove?: (rule: AccessRuleView) => void;
}

/**
 * A rule: whose it is, a row for each route and each part it names, in the
 * order they are tried, what it was asked over the period, and the buttons
 * that change it. A key marks a line that needs a token. Under its name, its
 * tokens, when it has some or a line needs one.
 * @param props - See {@link RuleRowsProps}.
 * @returns The rows, in a body of their own.
 */
export function RuleRows(props: RuleRowsProps) {
  const { rule, hosts, windows, nameOf, now, isSelected, onToggle } = props;
  const { onEdit, onRemove, guarded, hasParts, rules, onSelect } = props;
  const { onCreateToken, onReadToken, onDisable } = props;
  const { counts, label, kind, disabled } = rule;
  const lines = linesOf(rule, guarded);
  const span = lines.length;
  const tokens = tokensOf(rule, rules);
  const hasTokens = tokens.length > 0 || needsAnyToken(rule);
  return (
    <tbody
      data-testid="monitor-rule"
      data-selected={isSelected ? 'true' : undefined}
      className={classesOf(isSelected, disabled)}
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
                {hasTokens && (
                  <RuleTokens
                    ruleLabel={label}
                    tokens={tokens}
                    now={now}
                    onSelect={onSelect}
                    onCreate={
                      onCreateToken === undefined
                        ? undefined
                        : () => onCreateToken(rule)
                    }
                    onRead={onReadToken}
                    onDisable={onDisable}
                    onRemove={onRemove}
                  />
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
            {!hasParts && line.needsToken && <TokenKey />}
          </td>
          {hasParts && (
            <td className="monitor-nowrap">
              {line.part ?? <span className="monitor-faint">any</span>}
              {line.needsToken && <TokenKey />}
            </td>
          )}
          <LimitCells rule={rule} row={line.said} windows={windows} />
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
                  {onDisable !== undefined && kind !== 'everyone' && (
                    <Switch
                      className="monitor-switch"
                      checked={!disabled}
                      aria-label={`${disabled ? 'Enable' : 'Disable'} ${label}`}
                      onChange={() => onDisable(rule, !disabled)}
                    />
                  )}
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

function TokenKey() {
  return (
    <span className="monitor-rule__key" title="Needs a token">
      <Icon icon="key" size={12} />
    </span>
  );
}

function classesOf(isSelected: boolean, disabled: boolean) {
  const classes: string[] = [];
  if (isSelected) classes.push('monitor-row--selected');
  if (disabled) classes.push('monitor-rule--disabled');
  return classes.length > 0 ? classes.join(' ') : undefined;
}
