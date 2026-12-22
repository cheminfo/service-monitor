import { Button, Callout, HTMLTable, InputGroup, Tag } from '@blueprintjs/core';
import { useState } from 'react';

import { StickyHead } from '../StickyHead.tsx';
import type { MonitorClient } from '../apiClient.ts';
import { capitalize } from '../jobs/jobWords.ts';
import { messageOf } from '../requests/useLoaded.ts';
import type { AccessDecision, AddressCheckResponse } from '../types.ts';

import { NEEDS_TOKEN, POLICY_TAGS, usageWords } from './accessWords.ts';
import { routeNames } from './routeNames.ts';
import { rowName } from './ruleDraft.ts';
import { byTrial } from './ruleLines.ts';

/**
 * Ask what the rules say of an address, before or after changing them.
 * @param props - The monitor's client, and the parts of the routes.
 * @param props.client - Reads the decisions.
 * @param props.partName - What the parts are, such as `algorithm`; null when no route has any.
 * @returns The field, and a line for each route.
 */
export function AddressCheck(props: {
  client: MonitorClient;
  partName: string | null;
}) {
  const { client, partName } = props;
  const [address, setAddress] = useState('');
  const [checked, setChecked] = useState<AddressCheckResponse>();
  const [error, setError] = useState<string>();
  const check = async () => {
    setError(undefined);
    try {
      setChecked(await client.checkAddress(address.trim()));
    } catch (error_: unknown) {
      setChecked(undefined);
      setError(messageOf(error_));
    }
  };

  return (
    <>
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
      {checked !== undefined && (
        <Decisions checked={checked} partName={partName} />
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
    </>
  );
}

/**
 * What an address may send on each route, what it used, and which rule says
 * so.
 * @param props - The answer.
 * @param props.checked - The decisions, route by route.
 * @param props.partName - What the parts are; null when no route has any.
 * @returns The table, or a note when no route is guarded.
 */
function Decisions(props: {
  checked: AddressCheckResponse;
  partName: string | null;
}) {
  const { checked, partName } = props;
  const { routes } = checked;
  if (routes.length === 0) {
    return <p className="monitor-note">No route is guarded.</p>;
  }
  const guarded: string[] = [];
  for (const { route } of routes) guarded.push(route);
  const nameOf = routeNames(guarded);
  return (
    <div className="monitor-scroll">
      <HTMLTable compact striped className="monitor-table">
        <StickyHead>
          <tr>
            <th>Route</th>
            {partName !== null && <th>{capitalize(partName)}</th>}
            <th>Rule</th>
            <th>Used now</th>
            <th>Why</th>
          </tr>
        </StickyHead>
        <tbody>
          {routes.toSorted(byTrial).map((decision) => {
            const { route, part, usage, reason } = decision;
            const { text, intent } = tagOf(decision);
            return (
              <tr key={rowName({ route, part })} data-testid="monitor-decision">
                <td title={route}>{nameOf(route)}</td>
                {partName !== null && (
                  <td>{part ?? <span className="monitor-faint">any</span>}</td>
                )}
                <td>
                  <Tag minimal intent={intent}>
                    {text}
                  </Tag>
                </td>
                <td className="monitor-nowrap">{usageWords(usage)}</td>
                <td>{reason}</td>
              </tr>
            );
          })}
        </tbody>
      </HTMLTable>
    </div>
  );
}

/**
 * How a decision is said: a part that needs a token is closed, not refused.
 * @param decision - the decision
 * @returns the words and the colour of its tag
 */
function tagOf(decision: AccessDecision) {
  const { verdict, needsToken, namedPart } = decision;
  const isClosed = needsToken && verdict === 'block' && namedPart === null;
  return isClosed ? NEEDS_TOKEN : POLICY_TAGS[verdict];
}
