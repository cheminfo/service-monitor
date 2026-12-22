import { Button, Callout, InputGroup, Spinner, Tag } from '@blueprintjs/core';
import { useCallback, useState } from 'react';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import { useLoaded } from '../requests/useLoaded.ts';
import type { AccessStatusResponse, AccessStatusToken } from '../types.ts';

import { StatusRoutes } from './StatusRoutes.tsx';

/**
 * Where the host answers what the access rules allow the address asking.
 */
export interface AccessStatusProps {
  /**
   * The route registered with `registerAccessStatus`: `/v1/access/status`.
   */
  url: string;
  /**
   * The fetch to call.
   * @default globalThis.fetch
   */
  fetcher?: typeof fetch;
}

/**
 * What the reader's address may send on each route, what it used of its
 * limits, what it sent lately, and what a token it types adds. It needs no
 * sign-in: the host's route reads the address of the request.
 * @param props - See {@link AccessStatusProps}.
 * @returns The page's content.
 */
export function AccessStatus(props: AccessStatusProps) {
  const { url, fetcher = fetch.bind(globalThis) } = props;
  const [typed, setTyped] = useState('');
  const [token, setToken] = useState('');
  const load = useCallback(
    () => readStatus(url, fetcher, token),
    [url, fetcher, token],
  );
  const { value, error, reload } = useLoaded(load);
  if (value === undefined) {
    return error === undefined ? (
      <Spinner size={20} />
    ) : (
      <Callout intent="danger" title="The access could not be read">
        {error}
      </Callout>
    );
  }
  const { address, hasOwnRule, routes, partName, requests } = value;
  return (
    <div className="monitor-status" data-testid="monitor-access-status">
      <p>
        Your address is <code>{address}</code>.{' '}
        {hasOwnRule
          ? 'A rule of this service names it.'
          : 'No rule names it, so the rule of everyone applies.'}
      </p>
      <h3>What it may send</h3>
      <StatusRoutes routes={routes} partName={partName} />
      <h3>A token</h3>
      <form
        className="monitor-status__token"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim() === token) reload();
          setToken(typed.trim());
        }}
      >
        <InputGroup
          size="small"
          type="password"
          leftIcon="key"
          aria-label="Token"
          placeholder="sat_…"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onValueChange={setTyped}
        />
        <Button size="small" type="submit" text="Check" />
        {token !== '' && (
          <Button
            size="small"
            variant="minimal"
            text="Without it"
            onClick={() => {
              setTyped('');
              setToken('');
            }}
          />
        )}
      </form>
      {value.token !== null && (
        <TokenState token={value.token} partName={partName} />
      )}
      <h3>What it sent</h3>
      <table className="monitor-status__counts">
        <tbody>
          {requests.map(({ days, served, refused }) => (
            <tr key={days}>
              <th>{days === 1 ? 'Last day' : `Last ${days} days`}</th>
              <td>{formatInteger(served)} served</td>
              <td>{formatInteger(refused)} refused</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TokenState(props: {
  token: AccessStatusToken;
  partName: string | null;
}) {
  const { token, partName } = props;
  const { isAccepted, problem, route, part, expiresAt } = token;
  if (!isAccepted) {
    return (
      <Callout intent="warning" icon="key">
        {problem}
      </Callout>
    );
  }
  const ends =
    expiresAt === null
      ? 'It never ends.'
      : `It ends ${formatRelativeTime(expiresAt)}.`;
  return (
    <Callout intent="success" icon="key">
      It opens <code>{route}</code>
      {part !== null && (
        <>
          {' '}
          with {partName ?? 'part'} <Tag minimal>{part}</Tag>
        </>
      )}{' '}
      from this address. {ends} The table above shows what it allows.
    </Callout>
  );
}

async function readStatus(
  url: string,
  fetcher: typeof fetch,
  token: string,
): Promise<AccessStatusResponse> {
  const headers: Record<string, string> =
    token === '' ? {} : { authorization: `Bearer ${token}` };
  const response = await fetcher(url, { headers });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json() as Promise<AccessStatusResponse>;
}
