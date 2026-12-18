import { Alert, Button, Callout, SegmentedControl } from '@blueprintjs/core';
import { useCallback, useState } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import type { PeriodId } from '../requests/period.ts';
import { PERIODS, periodBounds } from '../requests/period.ts';
import { messageOf, useLoaded } from '../requests/useLoaded.ts';
import type { AccessRange } from '../types.ts';

import { AccessSettingsForm } from './AccessSettingsForm.tsx';
import { AddressCheck } from './AddressCheck.tsx';
import { BusiestAddresses } from './BusiestAddresses.tsx';
import type { RangeDialogProps } from './RangeDialog.tsx';
import { RangeDialog } from './RangeDialog.tsx';
import { RangeRequests } from './RangeRequests.tsx';
import { RangesTable } from './RangesTable.tsx';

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
 * Which addresses are served: the rule for the addresses no range names,
 * every range with its rule and its requests, the busiest addresses, and a
 * check of what the rules say of one address.
 * @param props - See {@link AccessPanelProps}.
 * @returns The panel.
 */
export function AccessPanel(props: AccessPanelProps) {
  const { client, canManage = false } = props;
  const [period, setPeriod] = useState<PeriodId>('week');
  const [readAt, setReadAt] = useState(() => Date.now());
  const [selectedId, setSelectedId] = useState<number>();
  const [editing, setEditing] = useState<RangeDialogProps['initial']>();
  const [removing, setRemoving] = useState<AccessRange>();
  const [actionError, setActionError] = useState<string>();
  const loadAccess = useCallback(
    () => client.access(periodBounds(period, readAt)),
    [client, period, readAt],
  );
  const loadAddresses = useCallback(
    () =>
      client.requestAddresses({ ...periodBounds(period, readAt), limit: 20 }),
    [client, period, readAt],
  );
  const access = useLoaded(loadAccess);
  const addresses = useLoaded(loadAddresses);
  const refresh = () => setReadAt(Date.now());
  const ranges = access.value?.ranges ?? [];
  const selected = ranges.find((range) => range.id === selectedId);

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
        {canManage && (
          <Button
            size="small"
            intent="primary"
            icon="add"
            text="Add a range"
            onClick={() => setEditing({ cidr: '', policy: 'allow' })}
          />
        )}
      </div>
      {(access.error ?? actionError) !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The rules were not read or kept"
        >
          {access.error ?? actionError}
        </Callout>
      )}
      {access.value !== undefined && (
        <AccessSettingsForm
          settings={access.value.settings}
          onSave={
            canManage
              ? (settings) =>
                  client.changeAccessSettings(settings).then(refresh)
              : undefined
          }
        />
      )}
      <h3>What the rules say of an address</h3>
      <AddressCheck client={client} />
      <h3>Ranges</h3>
      <RangesTable
        ranges={ranges}
        selectedId={selectedId}
        onSelect={setSelectedId}
        now={readAt}
        onEdit={canManage ? setEditing : undefined}
        onRemove={canManage ? setRemoving : undefined}
      />
      {selected !== undefined && (
        <RangeRequests
          client={client}
          range={selected}
          bounds={periodBounds(period, readAt)}
        />
      )}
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
        ranges={ranges}
        onAddRule={
          canManage
            ? (address) => setEditing({ cidr: address, policy: 'limit' })
            : undefined
        }
      />
      {editing !== undefined && (
        <RangeDialog
          initial={editing}
          onClose={() => setEditing(undefined)}
          onSave={(input) =>
            ('id' in editing
              ? client.changeRange(editing.id, input)
              : client.addRange(input)
            ).then(refresh)
          }
        />
      )}
      <Alert
        isOpen={removing !== undefined}
        intent="danger"
        icon="trash"
        confirmButtonText="Remove"
        cancelButtonText="Keep it"
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => {
          if (removing === undefined) return;
          setRemoving(undefined);
          setActionError(undefined);
          client.removeRange(removing.id).then(refresh, (error: unknown) => {
            setActionError(messageOf(error));
          });
        }}
      >
        Remove the rule of {removing?.cidr} ({removing?.label})? Its addresses
        then follow the settings; their past requests stay counted.
      </Alert>
    </section>
  );
}
