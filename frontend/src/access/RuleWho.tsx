import { Tag } from '@blueprintjs/core';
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
   * The tokens of the rule's lines.
   * @default undefined — none
   */
  children?: ReactNode;
}

/**
 * Whose requests a rule names: its label, its addresses, whether it is
 * disabled, when it ends, and its tokens. A host name shows its addresses on
 * hover.
 * @param props - See {@link RuleWhoProps}.
 * @returns The cell's content.
 */
export function RuleWho(props: RuleWhoProps) {
  const { rule, hosts, now, isSelected, onToggle, children } = props;
  const { id, kind, label, addresses, note } = rule;
  const { limitScope, expiresAt, disabled } = rule;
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
      {disabled && (
        <>
          {' '}
          <Tag minimal>Disabled</Tag>
        </>
      )}
      {kind === 'everyone' && (
        <div className="monitor-rule__line">Whoever no other rule names</div>
      )}
      {shown.map((address) => (
        <div key={address} className="monitor-rule__line">
          <Address
            address={address}
            host={hosts.find((one) => one.host === address)}
          />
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
 * An address, or a host name with what it stands for on hover, and why it was
 * not found last.
 * @param props - The address.
 * @param props.address - The range, or the host name.
 * @param props.host - The host name looked up; undefined for a range.
 * @returns It.
 */
function Address(props: { address: string; host: AccessHost | undefined }) {
  const { address, host } = props;
  if (host === undefined) return <code>{address}</code>;
  const { addresses, error, checkedAt } = host;
  const found =
    addresses.length > 0 ? addresses.join(', ') : 'No address found';
  return (
    <>
      <code
        className="monitor-host"
        title={`${found}\nLooked up ${formatRelativeTime(checkedAt)}`}
      >
        {address}
      </code>
      {error !== null && (
        <>
          {' '}
          <Tag minimal intent="warning">
            {error}
          </Tag>
        </>
      )}
    </>
  );
}
