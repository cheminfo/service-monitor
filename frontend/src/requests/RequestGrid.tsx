import { Tag } from '@blueprintjs/core';
import { formatDuration } from 'react-cheminfo/core';

import { statusIntent } from '../access/accessWords.ts';
import { formatLogTime } from '../logs/logLines.ts';
import type { RequestEntry } from '../types.ts';

import type { RequestFilterLinks, RequestPicture } from './requestCells.tsx';
import {
  RequestAccess,
  RequestAddress,
  RequestDetail,
  RequestPath,
  RequestSource,
} from './requestCells.tsx';

/**
 * What a grid of requests shows.
 */
export interface RequestGridProps extends RequestFilterLinks {
  /**
   * The requests, the newest first.
   */
  requests: readonly RequestEntry[];
  /**
   * The current instant, in unix milliseconds, to write a time of today short.
   */
  now: number;
  /**
   * Draws what each request asked for, at the top of its card.
   */
  renderPicture: RequestPicture;
}

/**
 * One card per request: what it asked for, drawn by the host, then the same
 * facts as a row of the table.
 * @param props - See {@link RequestGridProps}.
 * @returns The grid, or a note when there is no request.
 */
export function RequestGrid(props: RequestGridProps) {
  const { requests, now, renderPicture, onAddress, onRule } = props;
  if (requests.length === 0) {
    return <p className="monitor-note">No request matches.</p>;
  }
  return (
    <div className="monitor-request-grid">
      {requests.map((request) => (
        <article
          key={request.id}
          className="monitor-request-card"
          data-testid="monitor-request-card"
        >
          <div className="monitor-request-card__picture">
            {renderPicture(request)}
          </div>
          <div className="monitor-request-card__line">
            <span className="monitor-nowrap">
              {formatLogTime(request.at, now)}
            </span>
            <Tag minimal intent={statusIntent(request.status)}>
              {request.status}
            </Tag>
            <span className="monitor-nowrap">
              {formatDuration(request.durationMs, { subSecond: true })}
            </span>
            <RequestSource request={request} />
          </div>
          <div className="monitor-requests__path">
            <RequestPath request={request} />
          </div>
          <div className="monitor-request-card__line">
            <RequestAddress request={request} onAddress={onAddress} />
          </div>
          <div className="monitor-request-card__line">
            <RequestAccess request={request} onRule={onRule} />
          </div>
          {request.detail !== null && (
            <div className="monitor-requests__path">
              <RequestDetail request={request} />
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
