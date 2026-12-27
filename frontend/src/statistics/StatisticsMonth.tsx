import { Callout, HTMLTable, Spinner } from '@blueprintjs/core';
import { useCallback, useMemo } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import { useLoaded } from '../requests/useLoaded.ts';
import type {
  StatisticsGroup,
  StatisticsMonthResponse,
  StatisticsResponse,
} from '../types.ts';
import { monthId, monthName } from '../usage/usageWords.ts';

import {
  namedRoutes,
  requestsByHour,
  seriesName,
  visitsByDay,
} from './statisticsSeries.ts';

/**
 * Which month is read.
 */
export interface StatisticsMonthProps {
  client: MonitorClient;
  /**
   * The month's start, in unix milliseconds, UTC.
   */
  start: number;
  /**
   * The reading of the months: the month is read again with it.
   */
  readOf: StatisticsResponse | undefined;
  /**
   * What each route is called; the others are not listed.
   */
  routeNames: Readonly<Record<string, string>>;
}

/**
 * One month: its visits by day, its requests by hour, and what was asked for.
 * @param props - See {@link StatisticsMonthProps}.
 * @returns The month.
 */
export function StatisticsMonth(props: StatisticsMonthProps) {
  const { client, start, readOf, routeNames } = props;
  const load = useCallback(
    () =>
      readOf === undefined
        ? Promise.reject(new Error('The months were not read.'))
        : client.statisticsMonth(monthId(start)),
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
      {value === undefined && error === undefined && <Spinner size={24} />}
      {value !== undefined && (
        <MonthDetail statistics={value} routeNames={routeNames} />
      )}
    </>
  );
}

function MonthDetail(props: {
  statistics: StatisticsMonthResponse;
  routeNames: Readonly<Record<string, string>>;
}) {
  const { statistics, routeNames } = props;
  const days = useMemo(
    () => visitsByDay(statistics.month.start, statistics.days),
    [statistics],
  );
  const hours = useMemo(() => requestsByHour(statistics.hours), [statistics]);
  const routes = useMemo(
    () => namedRoutes(statistics.routes, routeNames),
    [statistics, routeNames],
  );
  return (
    <>
      <div className="monitor-grid">
        <div>
          <h4>Visits by day</h4>
          <RequestsChart
            stats={{ slots: days.slots, bucket: 'day' }}
            slotNames={days.names}
            groups={days.groups}
            nameOf={seriesName}
            label="Visits by day"
          />
        </div>
        <div>
          <h4>Requests by hour of the day</h4>
          <RequestsChart
            stats={{ slots: hours.slots, bucket: 'hour' }}
            slotNames={hours.names}
            groups={hours.groups}
            nameOf={seriesName}
            label="Requests by hour of the day"
          />
        </div>
      </div>
      {routes.length > 0 && <RoutesTable routes={routes} />}
    </>
  );
}

function RoutesTable(props: { routes: readonly StatisticsGroup[] }) {
  return (
    <>
      <h4>What was asked for</h4>
      <div className="monitor-scroll">
        <HTMLTable compact striped className="monitor-table">
          <tbody>
            {props.routes.map(({ key, requests }) => (
              <tr key={key} data-testid="statistics-route">
                <td>{key}</td>
                <td className="monitor-table__count">
                  {formatInteger(requests)}
                </td>
              </tr>
            ))}
          </tbody>
        </HTMLTable>
      </div>
    </>
  );
}
