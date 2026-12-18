import { Button, Callout, Checkbox, SegmentedControl } from '@blueprintjs/core';
import { useState } from 'react';
import { formatRelativeTime } from 'react-cheminfo/core';

import { messageOf } from '../requests/useLoaded.ts';
import type { AccessMode, AccessSettings } from '../types.ts';

import { LimitFields } from './LimitFields.tsx';
import { limitWords } from './accessWords.ts';

/**
 * The settings, and what keeps them when the reader may change them.
 */
export interface AccessSettingsFormProps {
  settings: AccessSettings;
  /**
   * Keep the settings: rejects with the server's sentence when it refuses.
   * @default undefined — the settings are shown, not changed
   */
  onSave?: (
    settings: Pick<AccessSettings, 'mode' | 'defaultLimit'>,
  ) => Promise<unknown>;
}

const MODES: Array<{ value: AccessMode; label: string }> = [
  { value: 'open', label: 'Serve every address' },
  { value: 'listed', label: 'Serve listed ranges only' },
];

/**
 * The rule for the addresses no range names: served or not, and their limit.
 * @param props - See {@link AccessSettingsFormProps}.
 * @returns The form, or the settings in words for a reader who may not change them.
 */
export function AccessSettingsForm(props: AccessSettingsFormProps) {
  const { settings, onSave } = props;
  const [mode, setMode] = useState(settings.mode);
  const [isLimited, setIsLimited] = useState(settings.defaultLimit !== null);
  const [requests, setRequests] = useState(
    String(settings.defaultLimit?.requests ?? 600),
  );
  const [windowMs, setWindowMs] = useState(
    settings.defaultLimit?.windowMs ?? 3_600_000,
  );
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const changed =
    settings.updatedAt === null
      ? 'Never changed.'
      : `Changed ${formatRelativeTime(settings.updatedAt)}${settings.changedBy === null ? '' : ` by ${settings.changedBy}`}.`;

  if (onSave === undefined) {
    return (
      <p className="monitor-note">
        {settings.mode === 'open'
          ? 'Every address no range names is served'
          : 'Only the addresses of a listed range are served'}
        {settings.mode === 'open' && settings.defaultLimit !== null
          ? `, at ${limitWords(settings.defaultLimit)}.`
          : '.'}{' '}
        {changed}
      </p>
    );
  }

  const save = () => {
    setError(undefined);
    setIsSaving(true);
    onSave({
      mode,
      defaultLimit: isLimited
        ? { requests: Number(requests), windowMs, scope: 'address' }
        : null,
    }).then(
      () => setIsSaving(false),
      (error_: unknown) => {
        setIsSaving(false);
        setError(messageOf(error_));
      },
    );
  };

  return (
    <div className="monitor-settings">
      <div className="monitor-form">
        <span>Addresses no range names</span>
        <SegmentedControl
          size="small"
          options={MODES}
          value={mode}
          onValueChange={(value) => setMode(value as AccessMode)}
        />
        {mode === 'open' && (
          <>
            <span />
            <Checkbox
              label="Limit each of them"
              checked={isLimited}
              onChange={(event) => setIsLimited(event.currentTarget.checked)}
            />
          </>
        )}
        {mode === 'open' && isLimited && (
          <LimitFields
            idPrefix="default"
            requests={requests}
            onRequestsChange={setRequests}
            windowMs={windowMs}
            onWindowChange={setWindowMs}
          />
        )}
      </div>
      <p className="monitor-note">{changed}</p>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The settings were not kept"
        >
          {error}
        </Callout>
      )}
      <Button
        size="small"
        intent="primary"
        text="Save the settings"
        loading={isSaving}
        onClick={save}
      />
    </div>
  );
}
