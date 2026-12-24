import {
  Button,
  Callout,
  HTMLTable,
  SegmentedControl,
  Spinner,
  Tag,
} from '@blueprintjs/core';
import { useCallback, useState } from 'react';
import { formatDuration, formatInteger } from 'react-cheminfo/core';

import { accessWords } from '../access/accessWords.ts';
import type { MonitorClient } from '../apiClient.ts';
import type { RequestStatsResponse } from '../types.ts';

import { RequestList } from './RequestList.tsx';
import { RequestsChart } from './RequestsChart.tsx';
import type { PeriodId } from './period.ts';
import {
  PERIODS,
  groupName,
  keysOf,
  meanDuration,
  periodBounds,
  sourceColumns,
} from './period.ts';
import type { RequestPicture } from './requestCells.tsx';
import type { RequestFilters } from './requestSearch.ts';
import { useLoaded } from './useLoaded.ts';

type GroupBy = 'source' | 'access' | 'route';

const GROUP_BY: Array<{ value: GroupBy; label: string }> = [
  { value: 'source', label: 'By source' },
  { value: 'access', label: 'By access' },
  { value: 'route', label: 'By route' },
];

const CHART_LABELS: Readonly<Record<GroupBy, string>> = {
  source: 'Requests by source',
  access: 'Requests by access',
  route: 'Requests by route',
};

/**
 * What the requests panel reads, and how it draws a request.
 */
export interface RequestsPanelProps {
  /**
   * Reads the routes.
   */
  client: MonitorClient;
  /**
   * Draws what a request asked for, such as the molecule it sent. When given,
   * the latest requests can be shown as a grid of cards.
   * @default undefined — the latest requests are a table
   */
  renderRequestPicture?: RequestPicture;
}

/**
 * The requests the service answered: their counts over a period, by source,
 * by access or by route, the routes' totals, and the latest requests.
 * @param props - See {@link RequestsPanelProps}.
 * @returns The panel.
 */
export function RequestsPanel(props: RequestsPanelProps) {
  const { client, renderRequestPicture } = props;
  const [period, setPeriod] = useState<PeriodId>('day');
  const [groupBy, setGroupBy] = useState<GroupBy>('source');
  const [readAt, setReadAt] = useState(() => Date.now());
  const [filters, setFilters] = useState<RequestFilters>({});
  const load = useCallback(
    () => client.requestStats(periodBounds(period, readAt)),
    [client, period, readAt],
  );
  const { value: stats, error } = useLoaded(load);

  return (
    <section className="monitor-panel" aria-labelledby="monitor-requests">
      <div className="monitor-panel__head">
        <h2 id="monitor-requests">Requests</h2>
        <SegmentedControl
          size="small"
          options={PERIODS}
          value={period}
          onValueChange={(value) => setPeriod(value as PeriodId)}
        />
        <SegmentedControl
          size="small"
          options={GROUP_BY}
          value={groupBy}
          onValueChange={(value) => setGroupBy(value as GroupBy)}
        />
        <Button
          size="small"
          icon="refresh"
          text="Refresh"
          onClick={() => setReadAt(Date.now())}
        />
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
      {stats === undefined ? (
        error === undefined && <Spinner size={24} />
      ) : (
        <>
          <p className="monitor-note">{totalsWords(stats)}</p>
          <RequestsChart
            stats={stats}
            groups={
              groupBy === 'source'
                ? stats.bySource
                : groupBy === 'access'
                  ? stats.byAccess
                  : stats.byRoute
            }
            nameOf={groupBy === 'access' ? accessWords : undefined}
            label={CHART_LABELS[groupBy]}
          />
          <RouteTotals
            stats={stats}
            onRoute={(route, part) =>
              setFilters({ ...filters, route, part: part ?? '' })
            }
          />
          <h3>Latest requests</h3>
          <RequestList
            client={client}
            sources={keysOf(stats.bySource)}
            filters={filters}
            onFiltersChange={setFilters}
            now={readAt}
            renderPicture={renderRequestPicture}
          />
        </>
      )}
    </section>
  );
}

/**
 * The totals of a period, in one sentence.
 * @param stats - the statistics
 * @returns e.g. `1,204 requests, 3 client errors, no server error, 42 ms on average.`
 */
function totalsWords(stats: RequestStatsResponse): string {
  const { totals } = stats;
  return `${formatInteger(totals.requests)} requests, ${formatInteger(totals.clientErrors)} client errors, ${formatInteger(totals.serverErrors)} server errors, ${formatDuration(meanDuration(totals), { style: 'spaced', subSecond: true })} on average.`;
}

/**
 * The totals of each route, and of each of its parts, over the period, the
 * busiest first.
 * @param props - The statistics, and what a route's click does.
 * @param props.stats - The statistics.
 * @param props.onRoute - Shows the requests of the route, or of its part, alone.
 * @returns The table.
 */
function RouteTotals(props: {
  stats: RequestStatsResponse;
  onRoute: (route: string, part: string | null) => void;
}) {
  const { stats, onRoute } = props;
  if (stats.byRoute.length === 0) return null;
  const sources = sourceColumns(stats);
  return (
    <div className="monitor-scroll">
      <HTMLTable compact striped className="monitor-table">
        <thead>
          <tr>
            <th>Route</th>
            <th className="monitor-table__count">Requests</th>
            {sources.map((source) => (
              <th
                key={source}
                className="monitor-table__count"
                title={`Requests answered, source: ${groupName(source)}`}
              >
                {groupName(source)}
              </th>
            ))}
            <th className="monitor-table__count">4xx</th>
            <th className="monitor-table__count">5xx</th>
            <th className="monitor-table__count">Mean time</th>
          </tr>
        </thead>
        <tbody>
          {stats.byRoute.map((group) => (
            <tr key={group.key}>
              <td>
                <button
                  type="button"
                  className="monitor-link"
                  title="Show this route's requests alone"
                  onClick={() => onRoute(group.route, group.part)}
                >
                  {group.route}
                </button>
                {group.part !== null && (
                  <Tag minimal className="monitor-part">
                    {group.part}
                  </Tag>
                )}
              </td>
              <td className="monitor-table__count">
                {formatInteger(group.requests)}
              </td>
              {sources.map((source) => (
                <td key={source} className="monitor-table__count">
                  {formatInteger(group.answered[source] ?? 0)}
                </td>
              ))}
              <td className="monitor-table__count">
                {formatInteger(group.clientErrors)}
              </td>
              <td className="monitor-table__count">
                {formatInteger(group.serverErrors)}
              </td>
              <td className="monitor-table__count">
                {formatDuration(meanDuration(group), { subSecond: true })}
              </td>
            </tr>
          ))}
        </tbody>
      </HTMLTable>
    </div>
  );
}
