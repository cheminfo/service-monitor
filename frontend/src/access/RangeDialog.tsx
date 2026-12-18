import {
  Button,
  Callout,
  Dialog,
  DialogBody,
  DialogFooter,
  HTMLSelect,
  InputGroup,
  SegmentedControl,
  TextArea,
} from '@blueprintjs/core';
import { useState } from 'react';

import { messageOf } from '../requests/useLoaded.ts';
import type {
  AccessPolicy,
  AccessRange,
  AccessRangeInput,
  RateLimitScope,
} from '../types.ts';

import { LimitFields } from './LimitFields.tsx';

/**
 * What the dialog edits, and what it calls to keep it.
 */
export interface RangeDialogProps {
  /**
   * The range changed, or the addresses a new one starts from.
   */
  initial: AccessRange | { cidr: string; policy: AccessPolicy };
  /**
   * Keep the range: rejects with the server's sentence when it refuses.
   */
  onSave: (input: AccessRangeInput) => Promise<unknown>;
  onClose: () => void;
}

const POLICIES: Array<{ value: AccessPolicy; label: string }> = [
  { value: 'allow', label: 'Allow' },
  { value: 'limit', label: 'Limit' },
  { value: 'block', label: 'Block' },
];

const HOUR = 3_600_000;
const EXPIRIES: ReadonlyArray<{ value: string; label: string; ms: number }> = [
  { value: 'never', label: 'Never', ms: 0 },
  { value: 'hour', label: 'In an hour', ms: HOUR },
  { value: 'day', label: 'In a day', ms: 24 * HOUR },
  { value: 'week', label: 'In a week', ms: 7 * 24 * HOUR },
  { value: 'month', label: 'In 30 days', ms: 30 * 24 * HOUR },
];

/**
 * A dialog to add a range of addresses or change one: its addresses, whose
 * they are, whether they are allowed, limited or blocked, and until when.
 * @param props - See {@link RangeDialogProps}.
 * @returns The dialog, open.
 */
export function RangeDialog(props: RangeDialogProps) {
  const { initial, onSave, onClose } = props;
  const existing = 'id' in initial ? initial : undefined;
  const [cidr, setCidr] = useState(initial.cidr);
  const [label, setLabel] = useState(existing?.label ?? '');
  const [policy, setPolicy] = useState<AccessPolicy>(initial.policy);
  const [requests, setRequests] = useState(
    String(existing?.limit?.requests ?? 60),
  );
  const [windowMs, setWindowMs] = useState(existing?.limit?.windowMs ?? 60_000);
  const [scope, setScope] = useState<RateLimitScope>(
    existing?.limit?.scope ?? 'address',
  );
  const [expiry, setExpiry] = useState(
    existing?.expiresAt == null ? 'never' : 'keep',
  );
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  const save = () => {
    const ms = EXPIRIES.find((one) => one.value === expiry)?.ms ?? 0;
    const input: AccessRangeInput = {
      cidr,
      label,
      policy,
      limit:
        policy === 'limit'
          ? { requests: Number(requests), windowMs, scope }
          : null,
      note,
      expiresAt:
        expiry === 'keep'
          ? (existing?.expiresAt ?? null)
          : ms === 0
            ? null
            : Date.now() + ms,
    };
    setError(undefined);
    setIsSaving(true);
    onSave(input).then(onClose, (error_: unknown) => {
      setIsSaving(false);
      setError(messageOf(error_));
    });
  };

  return (
    <Dialog
      isOpen
      title={existing === undefined ? 'Add a range' : `Change ${existing.cidr}`}
      onClose={onClose}
    >
      <DialogBody>
        <div className="monitor-form">
          <label htmlFor="range-cidr">Addresses</label>
          <InputGroup
            size="small"
            id="range-cidr"
            placeholder="192.0.2.0/24"
            value={cidr}
            onValueChange={setCidr}
          />
          <label htmlFor="range-label">Whose</label>
          <InputGroup
            size="small"
            id="range-label"
            placeholder="EPFL, a crawler, a partner…"
            value={label}
            onValueChange={setLabel}
          />
          <span>Rule</span>
          <SegmentedControl
            size="small"
            options={POLICIES}
            value={policy}
            onValueChange={(value) => setPolicy(value as AccessPolicy)}
          />
          {policy === 'limit' && (
            <LimitFields
              idPrefix="range"
              requests={requests}
              onRequestsChange={setRequests}
              windowMs={windowMs}
              onWindowChange={setWindowMs}
              scope={scope}
              onScopeChange={setScope}
            />
          )}
          <label htmlFor="range-expiry">Ends</label>
          <HTMLSelect
            minimal
            id="range-expiry"
            value={expiry}
            onChange={(event) => setExpiry(event.currentTarget.value)}
          >
            {existing?.expiresAt != null && (
              <option value="keep">
                {new Date(existing.expiresAt).toLocaleString('en-GB')}
              </option>
            )}
            {EXPIRIES.map((one) => (
              <option key={one.value} value={one.value}>
                {one.label}
              </option>
            ))}
          </HTMLSelect>
          <label htmlFor="range-note">Note</label>
          <TextArea
            size="small"
            id="range-note"
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
          />
        </div>
        {error !== undefined && (
          <Callout intent="danger" icon="error" title="The range was not kept">
            {error}
          </Callout>
        )}
      </DialogBody>
      <DialogFooter
        actions={
          <>
            <Button text="Cancel" onClick={onClose} />
            <Button
              intent="primary"
              text="Save"
              loading={isSaving}
              onClick={save}
            />
          </>
        }
      />
    </Dialog>
  );
}
