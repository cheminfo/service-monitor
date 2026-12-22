import { HTMLTable, Icon, Tag } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { formatDuration } from 'react-cheminfo/core';

import {
  ACCESS_TAGS,
  refusalWords,
  statusIntent,
} from '../access/accessWords.ts';
import { formatLogTime } from '../logs/logLines.ts';
import type { RequestEntry } from '../types.ts';

import { groupName } from './period.ts';

/**
 * What a table of requests shows.
 */
export interface RequestTableProps {
  /**
   * The requests, the newest first.
   */
  requests: readonly RequestEntry[];
  /**
   * The current instant, in unix milliseconds, to write a time of today short.
   */
  now: number;
  /**
   * Called with an address that is clicked, to show its requests alone.
   * @default undefined — the addresses are plain text
   */
  onAddress?: (address: string) => void;
  /**
   * Called with a rule that is clicked, to show its requests alone.
   * @default undefined — the rules are plain text
   */
  onRule?: (ruleId: number) => void;
}

/**
 * One row per request: when, what was asked, how it was answered, from which
 * address, what answered it, and which rule served it or why not. A request's detail opens under its row.
 * @param props - See {@link RequestTableProps}.
 * @returns The table, or a note when there is no request.
 */
export function RequestTable(props: RequestTableProps) {
  const { requests, now, onAddress, onRule } = props;
  if (requests.length === 0) {
    return <p className="monitor-note">No request matches.</p>;
  }
  return (
    <div className="monitor-scroll">
      <HTMLTable compact striped className="monitor-table monitor-requests">
        <thead>
          <tr>
            <th>Time</th>
            <th>Request</th>
            <th>Status</th>
            <th>Took</th>
            <th>Address</th>
            <th>Source</th>
            <th>Access</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => (
            <tr key={request.id} data-testid="monitor-request">
              <td className="monitor-nowrap">
                {formatLogTime(request.at, now)}
              </td>
              <td className="monitor-requests__path">
                <span className="monitor-faint">{request.method}</span>{' '}
                {request.path}
                {request.part !== null && (
                  <Tag minimal className="monitor-part">
                    {request.part}
                  </Tag>
                )}
                {request.detail !== null && (
                  <details>
                    <summary>Detail</summary>
                    <pre>{JSON.stringify(request.detail, null, 2)}</pre>
                  </details>
                )}
              </td>
              <td>
                <Tag minimal intent={statusIntent(request.status)}>
                  {request.status}
                </Tag>
              </td>
              <td className="monitor-nowrap">
                {formatDuration(request.durationMs, { subSecond: true })}
              </td>
              <td className="monitor-nowrap">
                <FilterLink
                  text={request.address}
                  title="Show this address's requests alone"
                  onClick={onAddress && (() => onAddress(request.address))}
                />
              </td>
              <td>
                {request.source === null ? (
                  <span className="monitor-faint">{groupName('')}</span>
                ) : (
                  <Tag minimal>{request.source}</Tag>
                )}
              </td>
              <td className="monitor-nowrap">
                <Tag minimal intent={ACCESS_TAGS[request.access].intent}>
                  {request.refusal === null
                    ? ACCESS_TAGS[request.access].text
                    : refusalWords(request.refusal)}
                </Tag>{' '}
                {request.ruleId !== null && (
                  <FilterLink
                    text={ruleText(request)}
                    title={
                      request.rule?.isToken
                        ? "Show this token's requests alone"
                        : "Show this rule's requests alone"
                    }
                    onClick={onRule && (() => onRule(request.ruleId as number))}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </HTMLTable>
    </div>
  );
}

/**
 * A value that filters the list when clicked, or plain text.
 * @param props - The value, and what a click does.
 * @param props.text - The value.
 * @param props.title - What a click does, in words.
 * @param props.onClick - Filters the list; plain text when absent.
 * @returns The value.
 */
function FilterLink(props: {
  text: ReactNode;
  title: string;
  onClick: (() => void) | undefined;
}) {
  const { text, title, onClick } = props;
  if (onClick === undefined) return text;
  return (
    <button
      type="button"
      className="monitor-link"
      title={title}
      onClick={onClick}
    >
      {text}
    </button>
  );
}

/**
 * Which rule decided a request, in its cell: its label, a key before a
 * token's name, or its id once it was removed.
 * @param request - the request
 * @returns the words
 */
function ruleText(request: RequestEntry): ReactNode {
  const { rule, ruleId } = request;
  if (rule === null) return `#${ruleId}`;
  if (!rule.isToken) return rule.label;
  return (
    <span className="monitor-nowrap">
      <Icon icon="key" size={12} /> {rule.label}
    </span>
  );
}
