import { Callout } from '@blueprintjs/core';
import { useCallback } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import type { PeriodBounds } from '../requests/period.ts';
import { useLoaded } from '../requests/useLoaded.ts';

import { accessWords } from './accessWords.ts';

/**
 * Whose requests are charted.
 */
export interface RuleRequestsProps {
  client: MonitorClient;
  /**
   * Whose rule it is.
   */
  name: string;
  ruleId: number;
  bounds: PeriodBounds;
}

/**
 * The requests one rule decided over a period, by the day: served, over
 * their limit or refused.
 * @param props - See {@link RuleRequestsProps}.
 * @returns The chart.
 */
export function RuleRequests(props: RuleRequestsProps) {
  const { client, name, ruleId, bounds } = props;
  const { from, to } = bounds;
  const load = useCallback(
    () => client.requestStats({ from, to, ruleId }),
    [client, from, to, ruleId],
  );
  const { value, error } = useLoaded(load);
  return (
    <div className="monitor-rule-requests" data-testid="monitor-rule-requests">
      <h4>{name}, by the day</h4>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The requests were not read"
        >
          {error}
        </Callout>
      )}
      {value !== undefined && (
        <RequestsChart
          stats={value}
          groups={value.byAccess}
          nameOf={accessWords}
          label={`Requests of ${name} by access`}
          height={160}
        />
      )}
    </div>
  );
}
