import { Button, Callout } from '@blueprintjs/core';
import { useCallback } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { MonitorClient } from '../apiClient.ts';
import { RequestsChart } from '../requests/RequestsChart.tsx';
import type { PeriodBounds } from '../requests/period.ts';
import { useLoaded } from '../requests/useLoaded.ts';
import type { AccessRule } from '../types.ts';

import { RefusedTable } from './RefusedTable.tsx';
import type { AccessSelection } from './accessSelection.ts';
import { refusalWords } from './accessWords.ts';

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
 * refused the most. A click on an address charts its own.
 * @param props - See {@link RefusedSectionProps}.
 * @returns The section.
 */
export function RefusedSection(props: RefusedSectionProps) {
  const { client, rules, bounds, selection, onSelect, onAddRule } = props;
  const { from, to } = bounds;
  const address = selection?.kind === 'address' ? selection.address : undefined;
  const loadAll = useCallback(
    () => client.refusals({ from, to, limit: 20 }),
    [client, from, to],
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
        </>
      )}
    </>
  );
}
