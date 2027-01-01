import { useMemo, useState } from 'react';
import { useDebouncedValue } from 'react-cheminfo/ui';

import type { RowsQuery } from '../types.ts';

/**
 * The rows a page holds, as a reader picks them.
 */
export const PAGE_SIZES: readonly number[] = [20, 50, 100, 500];

/**
 * How long a search is left still before it is read, in milliseconds.
 */
const SEARCH_DELAY = 300;

/**
 * The column a table is ordered by.
 */
export interface TableSort {
  column: string;
  isDescending: boolean;
}

/**
 * What a reader asks of a table read a page at a time, and the means to
 * change it. Another search, order or page size starts at the first page.
 */
export interface TableQuery {
  text: string;
  setText: (text: string) => void;
  sort: TableSort;
  setSort: (sort: TableSort) => void;
  size: number;
  setSize: (size: number) => void;
  setOffset: (offset: number) => void;
  /**
   * The search and the order, for an export of every page.
   */
  search: Pick<RowsQuery, 'q' | 'sort' | 'order'>;
  /**
   * The search, the order and the page.
   */
  query: RowsQuery;
}

/**
 * Hold the search, the order and the page of a table.
 * @param column - the column it is first ordered by, from the most
 * @returns them, and the means to change them
 */
export function useTableQuery(column: string): TableQuery {
  const [text, setText] = useState('');
  const [sort, setSort] = useState<TableSort>({ column, isDescending: true });
  const [size, setSize] = useState(PAGE_SIZES[0] as number);
  const [offset, setOffset] = useState(0);
  const settled = useDebouncedValue(text.trim(), SEARCH_DELAY);
  const search = useMemo<TableQuery['search']>(
    () => ({
      q: settled === '' ? undefined : settled,
      sort: sort.column,
      order: sort.isDescending ? 'desc' : 'asc',
    }),
    [settled, sort],
  );
  const query = useMemo<RowsQuery>(
    () => ({
      ...search,
      offset: offset === 0 ? undefined : offset,
      limit: size,
    }),
    [search, offset, size],
  );
  return {
    text,
    setText: (next) => {
      setText(next);
      setOffset(0);
    },
    sort,
    setSort: (next) => {
      setSort(next);
      setOffset(0);
    },
    size,
    setSize: (next) => {
      setSize(next);
      setOffset(0);
    },
    setOffset,
    search,
    query,
  };
}
