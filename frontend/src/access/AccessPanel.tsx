import { Button, Callout, SegmentedControl, Spinner } from '@blueprintjs/core';
import { useCallback, useMemo, useState } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import type { PeriodId } from '../requests/period.ts';
import { PERIODS, periodBounds } from '../requests/period.ts';
import { useLoaded } from '../requests/useLoaded.ts';

import { AddressCheck } from './AddressCheck.tsx';
import { BusiestAddresses } from './BusiestAddresses.tsx';
import { RefusalMessageForm } from './RefusalMessageForm.tsx';
import { RefusedSection } from './RefusedSection.tsx';
import { RulesSection } from './RulesSection.tsx';
import type { AccessSelection } from './accessSelection.ts';
import type { EditedRule } from './ruleDraft.ts';

/**
 * Where the access panel reads, and whether its reader changes the rules.
 */
export interface AccessPanelProps {
  client: MonitorClient;
  /**
   * Whether the reader may change the rules: the host's guard on the routes
   * that change them decides, and this only shows the controls.
   * @default false
   */
  canManage?: boolean;
}

/**
 * Who is served, and how much: the rules, what they say of an address, the
 * addresses refused and the busiest ones, and what a refused client is told.
 * @param props - See {@link AccessPanelProps}.
 * @returns The panel.
 */
export function AccessPanel(props: AccessPanelProps) {
  const { client, canManage = false } = props;
  const [period, setPeriod] = useState<PeriodId>('week');
  const [readAt, setReadAt] = useState(() => Date.now());
  const [selection, setSelection] = useState<AccessSelection>();
  const [edited, setEdited] = useState<EditedRule>();
  const bounds = useMemo(() => periodBounds(period, readAt), [period, readAt]);
  const loadAccess = useCallback(() => client.access(bounds), [client, bounds]);
  const loadAddresses = useCallback(
    () => client.requestAddresses({ ...bounds, limit: 20 }),
    [client, bounds],
  );
  const { value: access, error } = useLoaded(loadAccess);
  const addresses = useLoaded(loadAddresses);
  const refresh = () => setReadAt(Date.now());
  const addRule = canManage
    ? (address: string) =>
        setEdited({ kind: 'addresses', addresses: [address] })
    : undefined;

  return (
    <section className="monitor-panel" aria-labelledby="monitor-access">
      <div className="monitor-panel__head">
        <h2 id="monitor-access">Access</h2>
        <SegmentedControl
          size="small"
          options={PERIODS}
          value={period}
          onValueChange={(value) => setPeriod(value as PeriodId)}
        />
        <Button size="small" icon="refresh" text="Refresh" onClick={refresh} />
      </div>
      {error !== undefined && (
        <Callout intent="danger" icon="error" title="The rules were not read">
          {error}
        </Callout>
      )}
      {access === undefined ? (
        error === undefined && <Spinner size={24} />
      ) : (
        <>
          <RulesSection
            client={client}
            access={access}
            bounds={bounds}
            canManage={canManage}
            selection={selection}
            onSelect={setSelection}
            edited={edited}
            onEdit={setEdited}
            onChange={refresh}
          />
          <h3>What the rules say of an address</h3>
          <AddressCheck client={client} partName={access.settings.partName} />
          <RefusedSection
            client={client}
            rules={access.rules}
            bounds={bounds}
            selection={selection}
            onSelect={setSelection}
            onAddRule={addRule}
          />
          <h3>Busiest addresses</h3>
          {addresses.error !== undefined && (
            <Callout
              intent="danger"
              icon="error"
              title="The addresses were not read"
            >
              {addresses.error}
            </Callout>
          )}
          <BusiestAddresses
            addresses={addresses.value?.addresses ?? []}
            rules={access.rules}
            onAddRule={addRule}
          />
          <h3>What a refused client is told</h3>
          <RefusalMessageForm
            settings={access.settings}
            onSave={
              canManage
                ? (settings) =>
                    client.changeAccessSettings(settings).then(refresh)
                : undefined
            }
          />
        </>
      )}
    </section>
  );
}
