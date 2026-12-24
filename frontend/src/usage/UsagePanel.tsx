import { Button, Callout, HTMLTable, Spinner } from '@blueprintjs/core';
import { useCallback, useMemo, useState } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import { useLoaded } from '../requests/useLoaded.ts';
import type { UsagePeriod } from '../types.ts';

import { CountCells, CountHeads } from './UsageCells.tsx';
import { UsageMonth } from './UsageMonth.tsx';
import { monthName, monthSeries } from './usageWords.ts';

/**
 * What the usage panel reads.
 */
export interface UsagePanelProps {
  /**
   * Reads the routes.
   */
  client: MonitorClient;
}

/**
 * What the service answered since it counts: a chart of the last twelve
 * months, every month's totals, and one month in detail, the latest until
 * another is picked.
 * @param props - See {@link UsagePanelProps}.
 * @returns The panel.
 */
export function UsagePanel(props: UsagePanelProps) {
  const { client } = props;
  const [picked, setPicked] = useState<number>();
  const load = useCallback(() => client.usage(), [client]);
  const { value, error, reload } = useLoaded(load);
  const months = value?.months;
  const shown = picked ?? months?.[0]?.start;

  return (
    <section className="monitor-panel" aria-labelledby="monitor-usage">
      <div className="monitor-panel__head">
        <h2 id="monitor-usage">Usage</h2>
        <Button size="small" icon="refresh" text="Refresh" onClick={reload} />
      </div>
      {error !== undefined && (
        <Callout intent="danger" icon="error" title="The usage was not read">
          {error}
        </Callout>
      )}
      {months === undefined && error === undefined && <Spinner size={24} />}
      {months?.length === 0 && (
        <p className="monitor-note">No request came yet.</p>
      )}
      {months !== undefined && months.length > 0 && (
        <>
          <p className="monitor-note">
            Kept for good. Months, days and hours are in UTC. A visit ends after
            30 minutes without a request.
          </p>
          <MonthsTable months={months} shown={shown} onPick={setPicked} />
        </>
      )}
      {shown !== undefined && (
        <UsageMonth key={shown} client={client} start={shown} readOf={value} />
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
function MonthsTable(props: {
  months: readonly UsagePeriod[];
  shown: number | undefined;
  onPick: (start: number) => void;
}) {
  const { months, shown, onPick } = props;
  const { slots, names, groups } = useMemo(() => monthSeries(months), [months]);
  return (
    <>
      <RequestsChart
        stats={{ slots, bucket: 'day' }}
        slotNames={names}
        groups={groups}
        label="Requests by month"
      />
      <div className="monitor-scroll">
        <HTMLTable compact striped className="monitor-table">
          <thead>
            <tr>
              <th>Month</th>
              <th className="monitor-table__count">Visits</th>
              <th className="monitor-table__count">Addresses</th>
              <CountHeads />
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.start} data-testid="monitor-usage-month">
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
                  {formatInteger(month.addresses)}
                </td>
                <CountCells counts={month} />
              </tr>
            ))}
          </tbody>
        </HTMLTable>
      </div>
    </>
  );
}
