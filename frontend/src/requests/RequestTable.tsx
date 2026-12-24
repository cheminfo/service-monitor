import { HTMLTable, Tag } from '@blueprintjs/core';
import { formatDuration } from 'react-cheminfo/core';

import { statusIntent } from '../access/accessWords.ts';
import { formatLogTime } from '../logs/logLines.ts';
import type { RequestEntry } from '../types.ts';

import type { RequestFilterLinks } from './requestCells.tsx';
import {
  RequestAccess,
  RequestAddress,
  RequestDetail,
  RequestPath,
  RequestSource,
} from './requestCells.tsx';

/**
 * What a table of requests shows.
 */
export interface RequestTableProps extends RequestFilterLinks {
  /**
   * The requests, the newest first.
   */
  requests: readonly RequestEntry[];
  /**
   * The current instant, in unix milliseconds, to write a time of today short.
   */
  now: number;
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
                <RequestPath request={request} />
                <RequestDetail request={request} />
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
                <RequestAddress request={request} onAddress={onAddress} />
              </td>
              <td>
                <RequestSource request={request} />
              </td>
              <td className="monitor-nowrap">
                <RequestAccess request={request} onRule={onRule} />
              </td>
            </tr>
          ))}
        </tbody>
      </HTMLTable>
    </div>
  );
}
