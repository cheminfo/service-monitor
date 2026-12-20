import { Icon, Tag } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { formatRelativeTime } from 'react-cheminfo/core';

import type { AccessHost, AccessRule } from '../types.ts';

const SHOWN = 4;

/**
 * Whose rule it is, and what a click on its name does.
 */
export interface RuleWhoProps {
  rule: AccessRule;
  /**
   * The host names looked up.
   */
  hosts: readonly AccessHost[];
  /**
   * The current instant, in unix milliseconds, to mark a rule that ended.
   */
  now: number;
  isSelected: boolean;
  /**
   * Chart the rule's requests, or stop.
   */
  onToggle: () => void;
  /**
   * The tokens of the rule, when no line of it shows them.
   * @default undefined — none
   */
  children?: ReactNode;
}

/**
 * Whose requests a rule names: its label, its token, its addresses with what
 * its host names stand for, when it ends, and its tokens.
 * @param props - See {@link RuleWhoProps}.
 * @returns The cell's content.
 */
export function RuleWho(props: RuleWhoProps) {
  const { rule, hosts, now, isSelected, onToggle, children } = props;
  const { id, kind, label, addresses, hint, note } = rule;
  const { limitScope, expiresAt } = rule;
  const shown = addresses.slice(0, SHOWN);
  const rest = addresses.slice(SHOWN);
  return (
    <>
      <button
        type="button"
        className="monitor-link monitor-rule__name"
        aria-pressed={isSelected}
        title={note === '' ? 'Chart its requests' : note}
        onClick={onToggle}
      >
        {label}
      </button>{' '}
      <span className="monitor-faint">#{id}</span>
      {hint !== null && (
        <div className="monitor-rule__line">
          <Icon icon="key" size={12} /> <code>…{hint}</code>
          {addresses.length === 0 ? ' from any address' : ' only from'}
        </div>
      )}
      {kind === 'everyone' && (
        <div className="monitor-rule__line">Whoever no other rule names</div>
      )}
      {shown.map((address) => (
        <div key={address} className="monitor-rule__line">
          <code>{address}</code>
          <HostState host={hosts.find((one) => one.host === address)} />
        </div>
      ))}
      {rest.length > 0 && (
        <div className="monitor-rule__line" title={rest.join('\n')}>
          and {rest.length} more
        </div>
      )}
      {limitScope === 'rule' && (
        <div className="monitor-rule__line">Counted all together</div>
      )}
      {expiresAt !== null && (
        <div className="monitor-rule__line">
          <Tag minimal intent={expiresAt <= now ? 'none' : 'primary'}>
            {expiresAt <= now ? 'Ended' : 'Ends'}{' '}
            {formatRelativeTime(expiresAt)}
          </Tag>
        </div>
      )}
      {children}
    </>
  );
}

/**
 * What a host name stands for, and why it was not found last.
 * @param props - The host name.
 * @param props.host - The host name looked up; undefined for a range.
 * @returns Its addresses.
 */
function HostState(props: { host: AccessHost | undefined }) {
  const { host } = props;
  if (host === undefined) return null;
  const { addresses, error, checkedAt } = host;
  return (
    <span title={`Looked up ${formatRelativeTime(checkedAt)}`}>
      {addresses.length > 0 && ` = ${addresses.join(', ')}`}
      {error !== null && (
        <>
          {' '}
          <Tag minimal intent="warning">
            {error}
          </Tag>
        </>
      )}
    </span>
  );
}
