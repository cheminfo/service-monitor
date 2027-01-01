import { Callout } from '@blueprintjs/core';
import { useCallback } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import type { PeriodBounds } from '../requests/period.ts';
import { useLoaded } from '../requests/useLoaded.ts';
import { TableExport } from '../table/TableExport.tsx';
import { TablePager } from '../table/TablePager.tsx';
import { TableSearch } from '../table/TableSearch.tsx';
import { useTableQuery } from '../table/useTableQuery.ts';
import type { AccessRule } from '../types.ts';

import { BusiestAddresses } from './BusiestAddresses.tsx';
import { BUSIEST_HELP, EXPORT_LIMIT, busiestCells } from './addressTables.ts';

/**
 * What the busiest addresses are read from.
 */
export interface BusiestSectionProps {
  client: MonitorClient;
  rules: readonly AccessRule[];
  bounds: PeriodBounds;
  /**
   * Starts a rule for one address.
   * @default undefined — the addresses are read, not given rules
   */
  onAddRule?: (address: string) => void;
}

/**
 * The addresses that sent requests over the period, the busiest first:
 * searched, ordered by any column, a page at a time, and exported.
 * @param props - See {@link BusiestSectionProps}.
 * @returns The section.
 */
export function BusiestSection(props: BusiestSectionProps) {
  const { client, rules, bounds, onAddRule } = props;
  const table = useTableQuery('requests');
  const { text, setText, sort, setSort, query, search } = table;
  const load = useCallback(
    () => client.requestAddresses({ ...bounds, ...query }),
    [client, bounds, query],
  );
  const { value, error } = useLoaded(load);
  return (
    <>
      <div className="monitor-panel__head monitor-panel__head--section">
        <h3>Busiest addresses</h3>
        <TableSearch
          label="Search the busiest addresses"
          placeholder="47.82 requests:>1000"
          value={text}
          onChange={setText}
          help={BUSIEST_HELP}
        />
        <TableExport
          title="Busiest addresses"
          fileName="busiest-addresses"
          load={async () => {
            const all = { ...bounds, ...search, limit: EXPORT_LIMIT };
            const { addresses } = await client.requestAddresses(all);
            return busiestCells(addresses, rules);
          }}
        />
      </div>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The addresses were not read"
        >
          {error}
        </Callout>
      )}
      {value !== undefined && (
        <>
          <BusiestAddresses
            addresses={value.addresses}
            rules={rules}
            sort={sort}
            onSort={setSort}
            isSearched={search.q !== undefined}
            onAddRule={onAddRule}
          />
          <TablePager table={table} page={value} />
        </>
      )}
    </>
  );
}
