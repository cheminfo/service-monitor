import { useMemo, useRef, useState } from 'react';
import {
  chartSeriesColor,
  chartValuesExtent,
  formatInteger,
} from 'react-cheminfo/core';
import type { ChartSeries, ChartTrackEvent } from 'react-cheminfo/ui';
import { TrackedLineChart, useContainerSize } from 'react-cheminfo/ui';

import type { RequestBucket, RequestGroup } from '../types.ts';

import { groupName, slotLabels } from './period.ts';

/**
 * What a line of the chart is drawn from.
 */
export type ChartedGroup = Pick<RequestGroup, 'key' | 'requests' | 'counts'>;

/**
 * What a chart of requests draws.
 */
export interface RequestsChartProps {
  /**
   * The statistics: their slots and how they are cut.
   */
  stats: { slots: number[]; bucket: RequestBucket };
  /**
   * The groups drawn, a line each, in the order of their colours.
   */
  groups: readonly ChartedGroup[];
  /**
   * What a group is called.
   * @default groupName
   */
  nameOf?: (key: string) => string;
  /**
   * What each slot is called.
   * @default undefined — its time
   */
  slotNames?: string[];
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
  const { stats, groups, slotNames, nameOf = groupName } = props;
  const { label, height = 220 } = props;
  const container = useRef<HTMLDivElement>(null);
  const { width } = useContainerSize(container);
  const [tracked, setTracked] = useState<ChartTrackEvent | null>(null);
  const categories = useMemo(
    () => slotNames ?? slotLabels(stats.slots, stats.bucket),
    [slotNames, stats.slots, stats.bucket],
  );
  const series = useMemo(() => {
    const lines = new Array<ChartSeries>(groups.length);
    for (let index = 0; index < groups.length; index++) {
      const group = groups[index] as ChartedGroup;
      lines[index] = {
        id: group.key,
        label: nameOf(group.key),
        values: group.counts,
        color: chartSeriesColor(index),
      };
    }
    return lines;
  }, [groups, nameOf]);
  const most = useMemo(() => largestCount(groups), [groups]);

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
          y={{ domain: [0, most] }}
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
 * The most requests of one group in one slot.
 * @param groups - the groups
 * @returns the count, 1 at least so the axis has a height
 */
function largestCount(groups: readonly ChartedGroup[]): number {
  let extent = { min: 0, max: 1 };
  for (const { counts } of groups) {
    extent = chartValuesExtent(counts, { into: extent });
  }
  return extent.max;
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
