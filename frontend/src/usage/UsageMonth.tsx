import { Callout, Spinner } from '@blueprintjs/core';
import { useCallback, useMemo } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import { useLoaded } from '../requests/useLoaded.ts';
import type { UsageMonthResponse, UsageResponse } from '../types.ts';

import { UsageTable } from './UsageTable.tsx';
import { daySeries, hourSeries, monthId, monthName } from './usageWords.ts';

/**
 * Which month is read.
 */
export interface UsageMonthProps {
  client: MonitorClient;
  /**
   * The month's start, in unix milliseconds, UTC.
   */
  start: number;
  /**
   * The reading of the months: the month is read again with it.
   */
  readOf: UsageResponse | undefined;
}

/**
 * One month: its requests by day and by hour, and its busiest routes, pages,
 * addresses and programs.
 * @param props - See {@link UsageMonthProps}.
 * @returns The month.
 */
export function UsageMonth(props: UsageMonthProps) {
  const { client, start, readOf } = props;
  const load = useCallback(
    () =>
      readOf === undefined
        ? Promise.reject(new Error('The months were not read.'))
        : client.usageMonth(monthId(start)),
    [client, start, readOf],
  );
  const { value, error } = useLoaded(load);
  return (
    <>
      <h3>{monthName(start)}</h3>
      {error !== undefined && (
        <Callout intent="danger" icon="error" title="The month was not read">
          {error}
        </Callout>
      )}
      {value === undefined ? (
        error === undefined && <Spinner size={24} />
      ) : (
        <MonthDetail usage={value} />
      )}
    </>
  );
}

function MonthDetail(props: { usage: UsageMonthResponse }) {
  const { usage } = props;
  const { month, routes, addresses, statuses } = usage;
  const { sources, referrers, agents } = usage;
  const days = useMemo(
    () => daySeries(month.start, usage.days),
    [month, usage],
  );
  const hours = useMemo(() => hourSeries(usage.hours), [usage]);
  return (
    <>
      <div className="monitor-grid">
        <div>
          <h4>By day</h4>
          <RequestsChart
            stats={{ slots: days.slots, bucket: 'day' }}
            slotNames={days.names}
            groups={days.groups}
            label="Requests by day"
          />
        </div>
        <div>
          <h4>By hour of the day</h4>
          <RequestsChart
            stats={{ slots: hours.slots, bucket: 'hour' }}
            slotNames={hours.names}
            groups={hours.groups}
            label="Requests by hour of the day"
          />
        </div>
      </div>
      <UsageTable title="Routes" head="Route" groups={routes} />
      <UsageTable
        title={
          month.addresses > addresses.length
            ? `Addresses: the busiest of ${formatInteger(month.addresses)}`
            : 'Addresses'
        }
        head="Address"
        groups={addresses}
      />
      <UsageTable title="Status" groups={statuses} />
      <UsageTable title="Source" none="unnamed" groups={sources} />
      <UsageTable
        title="Referring sites"
        head="Site"
        none="none named"
        groups={referrers}
      />
      <UsageTable
        title="Programs"
        head="Program"
        none="none named"
        groups={agents}
      />
    </>
  );
}
