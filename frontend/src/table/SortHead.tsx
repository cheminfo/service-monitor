import { Icon } from '@blueprintjs/core';

import type { TableSort } from './useTableQuery.ts';

/**
 * The head of a column a table can be ordered by.
 */
export interface SortHeadProps {
  /**
   * The column, as the order names it.
   */
  column: string;
  title: string;
  /**
   * Whether it holds figures or times, first ordered from the most; a name is
   * first ordered from the first letter.
   * @default false
   */
  isFigure?: boolean;
  /**
   * Whether it is set to the right, as counts are.
   * @default false
   */
  isCount?: boolean;
  sort: TableSort;
  onSort: (sort: TableSort) => void;
}

/**
 * A head that orders the table by its column: a click picks it, a second one
 * turns the order round.
 * @param props - See {@link SortHeadProps}.
 * @returns The cell.
 */
export function SortHead(props: SortHeadProps) {
  const { column, title, isFigure = false, isCount = false } = props;
  const { sort, onSort } = props;
  const isSorted = sort.column === column;
  const direction = sort.isDescending ? 'descending' : 'ascending';
  return (
    <th
      className={isCount ? 'monitor-table__count' : undefined}
      aria-sort={isSorted ? direction : undefined}
    >
      <button
        type="button"
        className="monitor-sort"
        onClick={() =>
          onSort({
            column,
            isDescending: isSorted ? !sort.isDescending : isFigure,
          })
        }
      >
        {title}
        {isSorted && (
          <Icon
            size={12}
            icon={sort.isDescending ? 'caret-down' : 'caret-up'}
          />
        )}
      </button>
    </th>
  );
}
