import type { UsageCounts } from '../types.ts';

import { COUNT_COLUMNS } from './countColumns.ts';

/**
 * The heads of the figures.
 * @returns The cells.
 */
export function CountHeads() {
  return (
    <>
      {COUNT_COLUMNS.map(({ title }) => (
        <th key={title} className="monitor-table__count">
          {title}
        </th>
      ))}
    </>
  );
}

/**
 * The figures of a row.
 * @param props - The counts.
 * @param props.counts - What the row counts.
 * @returns The cells.
 */
export function CountCells(props: { counts: UsageCounts }) {
  const { counts } = props;
  return (
    <>
      {COUNT_COLUMNS.map(({ title, valueOf, format }) => (
        <td key={title} className="monitor-table__count">
          {format(valueOf(counts))}
        </td>
      ))}
    </>
  );
}
