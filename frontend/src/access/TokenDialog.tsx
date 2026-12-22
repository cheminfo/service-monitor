import {
  Button,
  Callout,
  Dialog,
  DialogBody,
  DialogFooter,
  InputGroup,
} from '@blueprintjs/core';
import { useState } from 'react';

import { messageOf } from '../requests/useLoaded.ts';
import type { AccessTokenInput, CreatedAccessToken } from '../types.ts';

import { CreatedToken } from './CreatedToken.tsx';
import { ExpiryRadios } from './RuleFields.tsx';
import { expiresAtOf } from './expiries.ts';

/**
 * The rule a token is created for, and what creates it.
 */
export interface TokenDialogProps {
  /**
   * Whose rule it is.
   */
  ruleLabel: string;
  /**
   * Whether the rule is everyone's, whose token is valid from any address.
   * @default false
   */
  isEveryone?: boolean;
  /**
   * Create the token: rejects with the server's sentence when it refuses.
   */
  onCreate: (input: AccessTokenInput) => Promise<CreatedAccessToken>;
  onClose: () => void;
}

/**
 * A dialog to create a token for a rule: a name and how long it is valid.
 * Once created, the token is shown in it.
 * @param props - See {@link TokenDialogProps}.
 * @returns The dialog, open.
 */
export function TokenDialog(props: TokenDialogProps) {
  const { ruleLabel, isEveryone = false, onCreate, onClose } = props;
  const [label, setLabel] = useState('');
  const [expiry, setExpiry] = useState('never');
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const [created, setCreated] = useState<CreatedAccessToken>();
  const create = () => {
    setError(undefined);
    setIsSaving(true);
    const expiresAt = expiresAtOf(expiry, Date.now());
    onCreate({ label, expiresAt }).then(setCreated, (error_: unknown) => {
      setError(messageOf(error_));
      setIsSaving(false);
    });
  };
  const isShown = created !== undefined;
  return (
    <Dialog
      isOpen
      title={`A token for ${ruleLabel}`}
      canOutsideClickClose={!isShown}
      canEscapeKeyClose={!isShown}
      onClose={onClose}
    >
      <DialogBody>
        {isShown ? (
          <CreatedToken label={created.label} token={created.token} />
        ) : (
          <>
            <p className="monitor-note">
              Its holder is served as {ruleLabel} says, from{' '}
              {isEveryone ? 'any address' : 'the addresses of that rule'}, on
              the lines that need a token too. Its requests are counted apart.
            </p>
            <div className="monitor-form">
              <label htmlFor="token-label">Name</label>
              <InputGroup
                size="small"
                id="token-label"
                placeholder="A customer, a script, a laboratory…"
                value={label}
                onValueChange={setLabel}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') create();
                }}
              />
              <span id="token-expiry">Ends</span>
              <ExpiryRadios
                labelledBy="token-expiry"
                value={expiry}
                kept={null}
                onChange={setExpiry}
              />
            </div>
            {error !== undefined && (
              <Callout intent="danger" icon="error" title="No token was made">
                {error}
              </Callout>
            )}
          </>
        )}
      </DialogBody>
      <DialogFooter
        actions={
          isShown ? (
            <Button intent="primary" text="Done" onClick={onClose} />
          ) : (
            <>
              <Button text="Cancel" onClick={onClose} />
              <Button
                intent="primary"
                text="Create"
                loading={isSaving}
                onClick={create}
              />
            </>
          )
        }
      />
    </Dialog>
  );
}
