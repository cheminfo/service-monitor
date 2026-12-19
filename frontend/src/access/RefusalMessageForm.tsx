import { Button, Callout, TextArea } from '@blueprintjs/core';
import { useState } from 'react';
import { formatRelativeTime } from 'react-cheminfo/core';

import { messageOf } from '../requests/useLoaded.ts';
import type { AccessSettings, AccessSettingsInput } from '../types.ts';

/**
 * The text, and what keeps it when the reader may change it.
 */
export interface RefusalMessageFormProps {
  settings: AccessSettings;
  /**
   * Keep the text: rejects with the server's sentence when it refuses.
   * @default undefined — the text is shown, not changed
   */
  onSave?: (settings: AccessSettingsInput) => Promise<unknown>;
}

/**
 * What a refused client is told after the reason, such as where to ask for
 * more access.
 * @param props - See {@link RefusalMessageFormProps}.
 * @returns The form, or the text alone for a reader who may not change it.
 */
export function RefusalMessageForm(props: RefusalMessageFormProps) {
  const { settings, onSave } = props;
  const { refusalMessage, defaultRefusalMessage, updatedAt } = settings;
  const [message, setMessage] = useState(refusalMessage ?? '');
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  if (onSave === undefined) {
    return (
      <p className="monitor-note" data-testid="monitor-refusal-message">
        {refusalMessage ?? defaultRefusalMessage}
      </p>
    );
  }
  const save = () => {
    setError(undefined);
    setIsSaving(true);
    onSave({ refusalMessage: message.trim() || null }).then(
      () => setIsSaving(false),
      (error_: unknown) => {
        setIsSaving(false);
        setError(messageOf(error_));
      },
    );
  };
  return (
    <div className="monitor-settings">
      <p className="monitor-note">
        A refused client reads why, then this text. Left blank, it reads the
        text in grey.
      </p>
      <TextArea
        fill
        size="small"
        id="refusal-message"
        aria-label="What a refused client is told"
        maxLength={1000}
        placeholder={defaultRefusalMessage}
        value={message}
        onChange={(event) => setMessage(event.currentTarget.value)}
      />
      {error !== undefined && (
        <Callout intent="danger" icon="error" title="The text was not kept">
          {error}
        </Callout>
      )}
      <div className="monitor-settings__save">
        <Button
          size="small"
          intent="primary"
          text="Save the message"
          loading={isSaving}
          onClick={save}
        />
        {updatedAt !== null && (
          <span className="monitor-faint">{changeWords(settings)}</span>
        )}
      </div>
    </div>
  );
}

function changeWords(settings: AccessSettings): string {
  const { updatedAt, changedBy } = settings;
  const by = changedBy === null ? '' : ` by ${changedBy}`;
  return `Changed ${formatRelativeTime(updatedAt ?? 0)}${by}`;
}
