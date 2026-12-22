import {
  Button,
  Classes,
  HTMLTable,
  Icon,
  PopoverNext,
  Switch,
} from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import type { AccessRuleView } from '../types.ts';

import { TokenCell } from './TokenCell.tsx';

/**
 * The tokens of a line of a rule, and what may be done with them.
 */
export interface RuleTokensProps {
  /**
   * What the line is called: `carbon nn`.
   */
  name: string;
  tokens: readonly AccessRuleView[];
  /**
   * The current instant, in unix milliseconds, to mark the tokens that ended.
   */
  now: number;
  /**
   * Chart the requests of a token.
   */
  onSelect: (id: number) => void;
  /**
   * Start a token for the line.
   * @default undefined — none can be created
   */
  onCreate?: () => void;
  /**
   * Read a token from the server, to copy it.
   * @default undefined — none can be copied
   */
  onRead?: (token: AccessRuleView) => Promise<string>;
  /**
   * Disable a token, or enable it again.
   * @default undefined — the tokens are read, not changed
   */
  onDisable?: (token: AccessRuleView, disabled: boolean) => void;
  /**
   * @default undefined — the tokens are read, not removed
   */
  onRemove?: (token: AccessRuleView) => void;
}

/**
 * How many tokens open a line, and a click that lists them: their name, their
 * last characters, when they end, and how often they were used.
 * @param props - See {@link RuleTokensProps}.
 * @returns The line, under whose rule it is.
 */
export function RuleTokens(props: RuleTokensProps) {
  const { name, tokens } = props;
  const count = tokens.length;
  return (
    <div className="monitor-rule__line">
      <PopoverNext
        placement="bottom-start"
        content={<TokenList {...props} />}
        popoverClassName="monitor-tokens"
      >
        <button
          type="button"
          className="monitor-link monitor-nowrap"
          data-testid="monitor-rule-tokens"
        >
          <Icon icon="key" size={12} /> {name}:{' '}
          {count === 0 ? 'no token' : `${count} token${count > 1 ? 's' : ''}`}
        </button>
      </PopoverNext>
    </div>
  );
}

function TokenList(props: RuleTokensProps) {
  const { name, tokens, now, onSelect, onRead } = props;
  const { onCreate, onDisable, onRemove } = props;
  return (
    <div className="monitor-tokens__body">
      <h4 className="monitor-form__label">The tokens that open {name}</h4>
      {tokens.length === 0 ? (
        <p className="monitor-note">None yet.</p>
      ) : (
        <HTMLTable compact className="monitor-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Token</th>
              <th>Ends</th>
              <th className="monitor-table__count">Requests</th>
              <th>Last</th>
              {(onDisable ?? onRemove) !== undefined && <th />}
            </tr>
          </thead>
          <tbody>
            {tokens.map((token) => (
              <TokenRow
                key={token.id}
                token={token}
                now={now}
                onSelect={onSelect}
                onRead={onRead}
                onDisable={onDisable}
                onRemove={onRemove}
              />
            ))}
          </tbody>
        </HTMLTable>
      )}
      {onCreate !== undefined && (
        <Button
          size="small"
          variant="minimal"
          icon="add"
          text="Create a token"
          className={Classes.POPOVER_DISMISS}
          onClick={onCreate}
        />
      )}
    </div>
  );
}

function TokenRow(
  props: Pick<
    RuleTokensProps,
    'now' | 'onSelect' | 'onRead' | 'onDisable' | 'onRemove'
  > & {
    token: AccessRuleView;
  },
) {
  const { token, now, onSelect, onRead, onDisable, onRemove } = props;
  const { id, label, expiresAt, disabled, counts } = token;
  const hasEnded = expiresAt !== null && expiresAt <= now;
  return (
    <tr className={disabled || hasEnded ? 'monitor-faint' : undefined}>
      <td>
        <button
          type="button"
          className={`monitor-link ${Classes.POPOVER_DISMISS}`}
          title="Chart its requests"
          onClick={() => onSelect(id)}
        >
          {label}
        </button>
      </td>
      <td className="monitor-nowrap">
        <TokenCell token={token} onRead={onRead} />
      </td>
      <td className="monitor-nowrap">
        {expiresAt === null
          ? 'never'
          : `${hasEnded ? 'ended ' : ''}${formatRelativeTime(expiresAt)}`}
      </td>
      <td className="monitor-table__count">{formatInteger(counts.requests)}</td>
      <td className="monitor-nowrap">
        {counts.lastAt === null ? '—' : formatRelativeTime(counts.lastAt)}
      </td>
      {(onDisable ?? onRemove) !== undefined && (
        <td className="monitor-nowrap monitor-rule__do">
          {onDisable !== undefined && (
            <Switch
              className="monitor-switch"
              checked={!disabled}
              aria-label={`${disabled ? 'Enable' : 'Disable'} the token ${label}`}
              onChange={() => onDisable(token, !disabled)}
            />
          )}
          {onRemove !== undefined && (
            <Button
              size="small"
              variant="minimal"
              icon="trash"
              intent="danger"
              className={Classes.POPOVER_DISMISS}
              aria-label={`Remove the token ${label}`}
              onClick={() => onRemove(token)}
            />
          )}
        </td>
      )}
    </tr>
  );
}
