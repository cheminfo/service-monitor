import { HTMLSelect } from '@blueprintjs/core';
import { ResultPager } from 'react-cheminfo/ui';

import type { RowsPage } from '../types.ts';

import type { TableQuery } from './useTableQuery.ts';
import { PAGE_SIZES } from './useTableQuery.ts';

/**
 * Which page of a table is on show.
 */
export interface TablePagerProps {
  table: TableQuery;
  page: RowsPage;
}

/**
 * The steps from page to page under a table, and how many rows a page holds.
 * @param props - See {@link TablePagerProps}.
 * @returns The pager, or nothing when every row fits the shortest page.
 */
export function TablePager(props: TablePagerProps) {
  const { table, page } = props;
  const { total, offset } = page;
  if (total <= (PAGE_SIZES[0] as number)) return null;
  return (
    <div className="monitor-table-pager">
      <ResultPager
        total={total}
        limit={table.size}
        offset={offset}
        noun="addresses"
        onOffsetChange={table.setOffset}
      />
      <HTMLSelect
        aria-label="Rows a page"
        value={table.size}
        onChange={(event) => table.setSize(Number(event.target.value))}
      >
        {PAGE_SIZES.map((size) => (
          <option key={size} value={size}>
            {size} rows
          </option>
        ))}
      </HTMLSelect>
    </div>
  );
}
