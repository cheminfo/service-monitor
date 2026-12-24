import { Button, HTMLTable, Icon } from '@blueprintjs/core';
import { useMemo, useState } from 'react';

import type { UsageGroup } from '../types.ts';

import { CountCells } from './UsageCells.tsx';
import { COUNT_COLUMNS } from './countColumns.ts';
import { sortGroups } from './sortGroups.ts';
import { keyName } from './usageWords.ts';

const SHORT = 10;

/**
 * A list of the month.
 */
export interface UsageTableProps {
  title: string;
  /**
   * The head of the first column.
   * @default `title`
   */
  head?: string;
  /**
   * What the requests without a value are called.
   * @default 'none'
   */
  none?: string;
  /**
   * The values, the busiest first.
   */
  groups: readonly UsageGroup[];
}

/**
 * The busiest values of a list, ten until all are asked for. A click on a
 * head orders them by it, a second one the other way; the row that sums the
 * others stays last.
 * @param props - See {@link UsageTableProps}.
 * @returns The table, or nothing when the list is empty.
 */
export function UsageTable(props: UsageTableProps) {
  const { title, head = title, none = 'none', groups } = props;
  const [order, setOrder] = useState({ column: 'Requests', isReversed: false });
  const [isWhole, setIsWhole] = useState(false);
  const sorted = useMemo(
    () => sortGroups(groups, order.column, order.isReversed),
    [groups, order],
  );
  if (groups.length === 0) return null;
  const shown = isWhole ? sorted : sorted.slice(0, SHORT);
  // A figure is first ordered from the most, a name from the first letter.
  const direction =
    (order.column === 'key') === order.isReversed ? 'descending' : 'ascending';
  const orderBy = (column: string) => {
    setOrder({
      column,
      isReversed: order.column === column && !order.isReversed,
    });
  };
  const headOf = (column: string, name: string, className?: string) => (
    <th
      key={column}
      className={className}
      aria-sort={order.column === column ? direction : undefined}
    >
      <button
        type="button"
        className="monitor-sort"
        onClick={() => orderBy(column)}
      >
        {name}
        {order.column === column && (
          <Icon
            size={12}
            icon={direction === 'ascending' ? 'caret-up' : 'caret-down'}
          />
        )}
      </button>
    </th>
  );
  return (
    <>
      <h4>{title}</h4>
      <div className="monitor-scroll">
        <HTMLTable compact striped className="monitor-table">
          <thead>
            <tr>
              {headOf('key', head)}
              {COUNT_COLUMNS.map((column) =>
                headOf(column.title, column.title, 'monitor-table__count'),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((group) => (
              <tr key={group.key} data-testid="monitor-usage-group">
                <td className="monitor-usage__key">
                  {keyName(group.key, none)}
                </td>
                <CountCells counts={group} />
              </tr>
            ))}
          </tbody>
        </HTMLTable>
      </div>
      {groups.length > SHORT && (
        <Button
          size="small"
          variant="minimal"
          text={isWhole ? 'Show ten' : `Show all ${groups.length}`}
          onClick={() => setIsWhole(!isWhole)}
        />
      )}
    </>
  );
}
