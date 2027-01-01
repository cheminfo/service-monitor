import { Button, HTMLTable } from '@blueprintjs/core';
import { useMemo, useState } from 'react';

import { SortHead } from '../table/SortHead.tsx';
import { TableExport } from '../table/TableExport.tsx';
import { TableSearch } from '../table/TableSearch.tsx';
import type { TableSort } from '../table/useTableQuery.ts';
import type { UsageGroup } from '../types.ts';

import { CountCells } from './UsageCells.tsx';
import { COUNT_COLUMNS } from './countColumns.ts';
import { searchGroups } from './searchGroups.ts';
import { sortGroups } from './sortGroups.ts';
import { USAGE_HELP, usageCells } from './usageExport.ts';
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
 * The busiest values of a list, ten until all are asked for, searched once
 * there are more, and exported. A click on a
 * head orders them by it, a second one the other way; the row that sums the
 * others stays last.
 * @param props - See {@link UsageTableProps}.
 * @returns The table, or nothing when the list is empty.
 */
export function UsageTable(props: UsageTableProps) {
  const { title, head = title, none = 'none', groups } = props;
  const [sort, setSort] = useState<TableSort>({
    column: 'Requests',
    isDescending: true,
  });
  const [text, setText] = useState('');
  const [isWhole, setIsWhole] = useState(false);
  const sorted = useMemo(
    () => sortGroups(searchGroups(groups, text), sort),
    [groups, text, sort],
  );
  if (groups.length === 0) return null;
  const shown = isWhole ? sorted : sorted.slice(0, SHORT);
  return (
    <>
      <div className="monitor-panel__head monitor-panel__head--section">
        <h4>{title}</h4>
        {groups.length > SHORT && (
          <TableSearch
            label={`Search: ${head}`}
            placeholder="Search"
            value={text}
            onChange={setText}
            help={USAGE_HELP}
          />
        )}
        <TableExport
          title={title}
          fileName={`usage-${head.toLowerCase()}`}
          load={() => usageCells(sorted, head, none)}
        />
      </div>
      <div className="monitor-scroll">
        <HTMLTable compact striped className="monitor-table">
          <thead>
            <tr>
              <SortHead
                column="key"
                title={head}
                sort={sort}
                onSort={setSort}
              />
              {COUNT_COLUMNS.map((column) => (
                <SortHead
                  key={column.title}
                  column={column.title}
                  title={column.title}
                  isFigure
                  isCount
                  sort={sort}
                  onSort={setSort}
                />
              ))}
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
      {sorted.length === 0 && <p className="monitor-note">Nothing matches.</p>}
      {sorted.length > SHORT && (
        <Button
          size="small"
          variant="minimal"
          text={isWhole ? 'Show ten' : `Show all ${sorted.length}`}
          onClick={() => setIsWhole(!isWhole)}
        />
      )}
    </>
  );
}
