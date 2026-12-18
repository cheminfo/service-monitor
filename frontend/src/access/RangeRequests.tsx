import { Callout } from '@blueprintjs/core';
import { useCallback } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import { useLoaded } from '../requests/useLoaded.ts';
import type { AccessRange } from '../types.ts';

/**
 * The requests of one range over a period, by the day, served, over their
 * limit or refused.
 * @param props - The client, the range, and the period.
 * @param props.client - Reads the statistics.
 * @param props.range - The range.
 * @param props.bounds - The period, in unix milliseconds.
 * @param props.bounds.from - Its start.
 * @param props.bounds.to - Its end.
 * @returns The chart.
 */
export function RangeRequests(props: {
  client: MonitorClient;
  range: AccessRange;
  bounds: { from: number; to: number };
}) {
  const { client, range, bounds } = props;
  const { from, to } = bounds;
  const load = useCallback(
    () => client.requestStats({ from, to, rangeId: range.id }),
    [client, from, to, range.id],
  );
  const { value, error } = useLoaded(load);
  return (
    <div
      className="monitor-range-requests"
      data-testid="monitor-range-requests"
    >
      <h4>
        {range.cidr} ({range.label}), by the day
      </h4>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The range's requests were not read"
        >
          {error}
        </Callout>
      )}
      {value !== undefined && (
        <RequestsChart
          stats={value}
          groups={value.byAccess}
          label={`Requests of ${range.cidr} by access`}
          height={160}
        />
      )}
    </div>
  );
}
