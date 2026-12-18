import { Button, Callout, InputGroup, Tag } from '@blueprintjs/core';
import { useState } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import { messageOf } from '../requests/useLoaded.ts';
import type { AccessDecision } from '../types.ts';

import { POLICY_TAGS } from './accessWords.ts';

/**
 * Ask what the rules say of an address, before or after changing them.
 * @param props - The monitor's client.
 * @param props.client - Reads the decision.
 * @returns The field and the answer.
 */
export function AddressCheck(props: { client: MonitorClient }) {
  const { client } = props;
  const [address, setAddress] = useState('');
  const [decision, setDecision] = useState<AccessDecision>();
  const [error, setError] = useState<string>();
  const check = async () => {
    setError(undefined);
    try {
      setDecision(await client.accessDecision(address.trim()));
    } catch (error_: unknown) {
      setDecision(undefined);
      setError(messageOf(error_));
    }
  };

  return (
    <div className="monitor-check-address">
      <form
        className="monitor-filters"
        onSubmit={(event) => {
          event.preventDefault();
          void check();
        }}
      >
        <InputGroup
          size="small"
          placeholder="198.51.100.7"
          aria-label="Address to check"
          value={address}
          onValueChange={setAddress}
        />
        <Button
          size="small"
          type="submit"
          text="Check"
          disabled={!address.trim()}
        />
      </form>
      {decision !== undefined && (
        <p className="monitor-note" data-testid="monitor-decision">
          <Tag minimal intent={POLICY_TAGS[decision.verdict].intent}>
            {POLICY_TAGS[decision.verdict].text}
          </Tag>{' '}
          {decision.reason}
        </p>
      )}
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The address was not checked"
        >
          {error}
        </Callout>
      )}
    </div>
  );
}
