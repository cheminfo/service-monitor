import { Button, Callout, HTMLTable, Spinner } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import { createMonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import { useLoaded } from '../requests/useLoaded.ts';
import type { StatisticsPeriod } from '../types.ts';
import { monthName } from '../usage/usageWords.ts';

import { StatisticsMonth } from './StatisticsMonth.tsx';
import { seriesName, visitsByMonth } from './statisticsSeries.ts';

const NO_NAMES: Readonly<Record<string, string>> = {};

/**
 * Where the statistics are read, and what the page says of them.
 */
export interface ServiceStatisticsProps {
  /**
   * The prefix `serviceStatisticsPlugin` is registered with, e.g. `/v1/admin`.
   */
  apiBasePath: string;
  /**
   * The fetch to call, to carry the host's authentication; give the same
   * function at every render, or every render reads the statistics again.
   * @default globalThis.fetch
   */
  fetcher?: typeof fetch;
  /**
   * @default 'Statistics'
   */
  title?: string;
  /**
   * What the site counts, in the words of its client.
   * @default undefined
   */
  note?: ReactNode;
  /**
   * What each route is called, by its key: `{ '/v1/items': 'Searches' }`. A
   * route without a name is not listed. Give the same object at every render.
   * @default {} — no route is listed
   */
  routeNames?: Readonly<Record<string, string>>;
}

/**
 * How much a service is used, for the client of a site: the visits of the last
 * twelve months, every month's totals, and one month in detail, the latest
 * until another is picked. It shows no address, no refusal and nothing of the
 * server.
 * @param props - See {@link ServiceStatisticsProps}.
 * @returns The page.
 */
export function ServiceStatistics(props: ServiceStatisticsProps) {
  const { apiBasePath, fetcher, note } = props;
  const { title = 'Statistics', routeNames = NO_NAMES } = props;
  const [picked, setPicked] = useState<number>();
  const client = useMemo(
    () => createMonitorClient(apiBasePath, fetcher),
    [apiBasePath, fetcher],
  );
  const load = useCallback(() => client.statistics(), [client]);
  const { value, error, reload } = useLoaded(load);
  const months = value?.months;
  const shown = picked ?? months?.[0]?.start;

  return (
    <section
      className="monitor-panel"
      aria-labelledby="service-statistics"
      data-testid="service-statistics"
    >
      <div className="monitor-panel__head">
        <h2 id="service-statistics">{title}</h2>
        <Button size="small" icon="refresh" text="Refresh" onClick={reload} />
      </div>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The statistics were not read"
        >
          {error}
        </Callout>
      )}
      {note !== undefined && <p className="monitor-note">{note}</p>}
      <p className="monitor-note">
        Months, days and hours are in UTC. A visit ends after 30 minutes without
        a request. Robots, such as those of search engines, are counted too.
      </p>
      {months === undefined && error === undefined && <Spinner size={24} />}
      {months?.length === 0 && <p className="monitor-note">No visit yet.</p>}
      {months !== undefined && months.length > 0 && (
        <Months months={months} shown={shown} onPick={setPicked} />
      )}
      {shown !== undefined && (
        <StatisticsMonth
          key={shown}
          client={client}
          start={shown}
          readOf={value}
          routeNames={routeNames}
        />
      )}
    </section>
  );
}

/**
 * The chart of the last twelve months, and the totals of every month.
 * @param props - The months, and what picking one does.
 * @param props.months - The months, the newest first.
 * @param props.shown - The start of the month shown in detail.
 * @param props.onPick - Shows a month in detail.
 * @returns The chart and the table.
 */
function Months(props: {
  months: readonly StatisticsPeriod[];
  shown: number | undefined;
  onPick: (start: number) => void;
}) {
  const { months, shown, onPick } = props;
  const { slots, names, groups } = useMemo(
    () => visitsByMonth(months),
    [months],
  );
  return (
    <>
      <RequestsChart
        stats={{ slots, bucket: 'day' }}
        slotNames={names}
        groups={groups}
        nameOf={seriesName}
        label="Visits by month"
      />
      <div className="monitor-scroll">
        <HTMLTable compact striped className="monitor-table">
          <thead>
            <tr>
              <th>Month</th>
              <th className="monitor-table__count">Visits</th>
              <th className="monitor-table__count">Visitors</th>
              <th className="monitor-table__count">Requests</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.start} data-testid="statistics-month">
                <td>
                  <button
                    type="button"
                    className="monitor-link"
                    aria-pressed={month.start === shown}
                    title="Show this month in detail"
                    onClick={() => onPick(month.start)}
                  >
                    {monthName(month.start)}
                  </button>
                </td>
                <td className="monitor-table__count">
                  {formatInteger(month.visits)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(month.visitors)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(month.requests)}
                </td>
              </tr>
            ))}
          </tbody>
        </HTMLTable>
      </div>
    </>
  );
}
