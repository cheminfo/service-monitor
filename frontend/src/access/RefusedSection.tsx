import { Button, Callout } from '@blueprintjs/core';
import { useCallback } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import type { PeriodBounds } from '../requests/period.ts';
import { useLoaded } from '../requests/useLoaded.ts';
import { TableExport } from '../table/TableExport.tsx';
import { TablePager } from '../table/TablePager.tsx';
import { TableSearch } from '../table/TableSearch.tsx';
import { useTableQuery } from '../table/useTableQuery.ts';
import type { AccessRule } from '../types.ts';

import { RefusedTable } from './RefusedTable.tsx';
import type { AccessSelection } from './accessSelection.ts';
import { refusalWords } from './accessWords.ts';
import { EXPORT_LIMIT, REFUSED_HELP, refusedCells } from './addressTables.ts';

/**
 * What the refusals are read from, and what they share with the panel.
 */
export interface RefusedSectionProps {
  client: MonitorClient;
  rules: readonly AccessRule[];
  bounds: PeriodBounds;
  selection: AccessSelection | undefined;
  onSelect: (selection: AccessSelection | undefined) => void;
  /**
   * Starts a rule for one address.
   * @default undefined — the addresses are read, not given rules
   */
  onAddRule?: (address: string) => void;
}

/**
 * The requests refused over the period: how many by reason, and the addresses
 * refused, searched, ordered by any column, a page at a time, and exported. A
 * click on an address charts its own.
 * @param props - See {@link RefusedSectionProps}.
 * @returns The section.
 */
export function RefusedSection(props: RefusedSectionProps) {
  const { client, rules, bounds, selection, onSelect, onAddRule } = props;
  const { from, to } = bounds;
  const address = selection?.kind === 'address' ? selection.address : undefined;
  const table = useTableQuery('refused');
  const { text, setText, sort, setSort, query, search } = table;
  const loadAll = useCallback(
    () => client.refusals({ from, to, ...query }),
    [client, from, to, query],
  );
  const loadCharted = useCallback(
    () =>
      address === undefined
        ? Promise.resolve(undefined)
        : client.refusals({ from, to, address, limit: 1 }),
    [client, from, to, address],
  );
  const all = useLoaded(loadAll);
  const one = useLoaded(loadCharted);
  const error = all.error ?? one.error;
  const charted = (address === undefined ? undefined : one.value) ?? all.value;
  return (
    <>
      <div className="monitor-panel__head monitor-panel__head--section">
        <h3>Refused addresses</h3>
        {address !== undefined && (
          <Button
            size="small"
            variant="minimal"
            icon="cross"
            text={`Only ${address}`}
            title="Chart every address again"
            onClick={() => onSelect(undefined)}
          />
        )}
        <TableSearch
          label="Search the refused addresses"
          placeholder="47.82 refused:>100"
          value={text}
          onChange={setText}
          help={REFUSED_HELP}
        />
        <TableExport
          title="Refused addresses"
          fileName="refused-addresses"
          load={async () => {
            const every = { from, to, ...search, limit: EXPORT_LIMIT };
            const { addresses } = await client.refusals(every);
            return refusedCells(addresses, rules);
          }}
        />
      </div>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The refusals were not read"
        >
          {error}
        </Callout>
      )}
      {all.value !== undefined && charted !== undefined && (
        <>
          <p className="monitor-note" data-testid="monitor-refused-totals">
            {formatInteger(all.value.totals.requests)} requests refused, from{' '}
            {formatInteger(all.value.totals.addresses)} addresses.
          </p>
          {charted.byRefusal.length > 0 && (
            <RequestsChart
              stats={charted}
              groups={charted.byRefusal}
              nameOf={refusalWords}
              label="Requests refused, by reason"
              height={160}
            />
          )}
          <RefusedTable
            addresses={all.value.addresses}
            rules={rules}
            sort={sort}
            onSort={setSort}
            selected={address}
            onSelect={(picked) =>
              onSelect(
                picked === undefined
                  ? undefined
                  : { kind: 'address', address: picked },
              )
            }
            onAddRule={onAddRule}
          />
          {all.value.total === 0 && search.q !== undefined && (
            <p className="monitor-note">No address matches.</p>
          )}
          <TablePager table={table} page={all.value} />
        </>
      )}
    </>
  );
}
