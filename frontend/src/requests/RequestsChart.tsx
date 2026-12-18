import { useMemo, useRef, useState } from 'react';
import { chartSeriesColor, formatInteger } from 'react-cheminfo/core';
import type { ChartSeries, ChartTrackEvent } from 'react-cheminfo/ui';
import { TrackedLineChart, useContainerSize } from 'react-cheminfo/ui';

import type { RequestGroup, RequestStatsResponse } from '../types.ts';

import { groupName, slotLabels } from './period.ts';

/**
 * What a chart of requests draws.
 */
export interface RequestsChartProps {
  /**
   * The statistics: their slots and how they are cut.
   */
  stats: RequestStatsResponse;
  /**
   * The groups drawn, a line each, in the order of their colours.
   */
  groups: readonly RequestGroup[];
  /**
   * What a screen reader is told the chart shows.
   */
  label: string;
  /**
   * @default 220
   */
  height?: number;
}

/**
 * The requests of each group, slot by slot, with a legend of their totals
 * and, under the pointer, the count of each group in that slot.
 * @param props - See {@link RequestsChartProps}.
 * @returns The chart, or a note when no request came in the period.
 */
export function RequestsChart(props: RequestsChartProps) {
  const { stats, groups, label, height = 220 } = props;
  const container = useRef<HTMLDivElement>(null);
  const { width } = useContainerSize(container);
  const [tracked, setTracked] = useState<ChartTrackEvent | null>(null);
  const categories = useMemo(
    () => slotLabels(stats.slots, stats.bucket),
    [stats.slots, stats.bucket],
  );
  const series = useMemo(() => {
    const lines = new Array<ChartSeries>(groups.length);
    for (let index = 0; index < groups.length; index++) {
      const group = groups[index] as RequestGroup;
      lines[index] = {
        id: group.key,
        label: groupName(group.key),
        values: group.counts,
        color: chartSeriesColor(index),
      };
    }
    return lines;
  }, [groups]);

  if (groups.length === 0) {
    return <p className="monitor-note">No request came in this period.</p>;
  }
  return (
    <div className="monitor-chart" ref={container}>
      {width > 0 && (
        <TrackedLineChart
          categories={categories}
          series={series}
          width={width}
          height={height}
          label={label}
          onTrack={setTracked}
        />
      )}
      <ul className="monitor-legend">
        {series.map((line, index) => (
          <li key={line.id}>
            <span
              className="monitor-legend__swatch"
              style={{ background: line.color }}
            />
            {line.label}{' '}
            <span className="monitor-faint">
              {formatInteger(groups[index]?.requests ?? 0)}
            </span>
          </li>
        ))}
      </ul>
      <p className="monitor-note">{readout(tracked)}</p>
    </div>
  );
}

/**
 * What stands under the pointer, in words.
 * @param tracked - the slot under the pointer, or null
 * @returns e.g. `14:00: cache 12, spinus 3`
 */
function readout(tracked: ChartTrackEvent | null): string {
  if (tracked === null) return 'Point at the chart to read a slot.';
  const parts: string[] = [];
  for (const value of tracked.values) {
    parts.push(`${value.label} ${formatInteger(value.value)}`);
  }
  return `${tracked.label}: ${parts.join(', ')}`;
}
