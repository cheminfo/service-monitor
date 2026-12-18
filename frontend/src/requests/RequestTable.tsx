import { HTMLTable, Tag } from '@blueprintjs/core';
import { formatDuration } from 'react-cheminfo/core';

import { ACCESS_TAGS, statusIntent } from '../access/accessWords.ts';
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
}

/**
 * One row per request: when, what was asked, how it was answered, from
 * where, what answered it and what the rules did with it. A request's
 * detail opens under its row.
 * @param props - See {@link RequestTableProps}.
 * @returns The table, or a note when there is no request.
 */
export function RequestTable(props: RequestTableProps) {
  const { requests, now, onAddress } = props;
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
                {onAddress === undefined ? (
                  request.address
                ) : (
                  <button
                    type="button"
                    className="monitor-link"
                    title="Show this address's requests alone"
                    onClick={() => onAddress(request.address)}
                  >
                    {request.address}
                  </button>
                )}
              </td>
              <td>
                {request.source === null ? (
                  <span className="monitor-faint">{groupName('')}</span>
                ) : (
                  <Tag minimal>{request.source}</Tag>
                )}
              </td>
              <td>
                <Tag minimal intent={ACCESS_TAGS[request.access].intent}>
                  {ACCESS_TAGS[request.access].text}
                </Tag>
              </td>
            </tr>
          ))}
        </tbody>
      </HTMLTable>
    </div>
  );
}
