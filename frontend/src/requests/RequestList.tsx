import { Button, Callout, InputGroup } from '@blueprintjs/core';
import { useCallback, useState } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import type { RequestEntry } from '../types.ts';

import { RequestFilterSelects } from './RequestFilterSelects.tsx';
import { RequestTable } from './RequestTable.tsx';
import type { RequestFilters } from './requestSearch.ts';
import { messageOf, useLoaded } from './useLoaded.ts';

/**
 * Where a list of requests reads them, and what it offers to filter by.
 */
export interface RequestListProps {
  client: MonitorClient;
  /**
   * The sources the statistics name, `''` for none.
   */
  sources: readonly string[];
  /**
   * The filters, held by the page so a chart or a table can set them.
   */
  filters: RequestFilters;
  onFiltersChange: (filters: RequestFilters) => void;
  /**
   * The current instant, in unix milliseconds.
   */
  now: number;
}

/**
 * The latest requests, newest first, filtered by address, source, access and
 * failure, with the older ones a page at a time.
 * @param props - See {@link RequestListProps}.
 * @returns The list.
 */
export function RequestList(props: RequestListProps) {
  const { client, sources, filters, onFiltersChange, now } = props;
  const [address, setAddress] = useState(filters.address ?? '');
  const load = useCallback(() => client.requests(filters), [client, filters]);
  const { value, error } = useLoaded(load);
  const [older, setOlder] = useState<{
    key: RequestFilters;
    requests: RequestEntry[];
    nextBefore: number | null;
  }>();
  const [olderError, setOlderError] = useState<string>();
  const isSameFilters = older?.key === filters;
  const requests = isSameFilters
    ? [...(value?.requests ?? []), ...older.requests]
    : (value?.requests ?? []);
  const nextBefore = isSameFilters
    ? older.nextBefore
    : (value?.nextBefore ?? null);
  const change = (next: RequestFilters) => {
    setOlder(undefined);
    onFiltersChange(next);
  };
  const readOlder = () => {
    if (nextBefore === null) return;
    setOlderError(undefined);
    client.requests({ ...filters, before: nextBefore }).then(
      (page) => {
        setOlder((previous) => ({
          key: filters,
          requests: [
            ...(previous?.key === filters ? previous.requests : []),
            ...page.requests,
          ],
          nextBefore: page.nextBefore,
        }));
      },
      (error_: unknown) => setOlderError(messageOf(error_)),
    );
  };

  return (
    <div className="monitor-requests-list">
      <form
        className="monitor-filters"
        onSubmit={(event) => {
          event.preventDefault();
          change({ ...filters, address: address.trim() || undefined });
        }}
      >
        <InputGroup
          size="small"
          leftIcon="search"
          placeholder="Address"
          value={address}
          onValueChange={setAddress}
          aria-label="Address"
        />
        <RequestFilterSelects
          sources={sources}
          filters={filters}
          onChange={change}
        />
        {(filters.address ?? filters.route ?? filters.ruleId) !== undefined && (
          <Button
            size="small"
            variant="minimal"
            icon="cross"
            text="Every address, rule and route"
            onClick={() => {
              setAddress('');
              change({
                ...filters,
                address: undefined,
                ruleId: undefined,
                route: undefined,
                part: undefined,
              });
            }}
          />
        )}
      </form>
      {filters.route !== undefined && (
        <p className="monitor-note">
          Only {filters.route}
          {filters.part ? ` with ${filters.part}` : ''}.
        </p>
      )}
      {filters.ruleId !== undefined && (
        <p className="monitor-note">Only rule #{filters.ruleId}.</p>
      )}
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The requests were not read"
        >
          {error}
        </Callout>
      )}
      <RequestTable
        requests={requests}
        now={now}
        onAddress={(picked) => {
          setAddress(picked);
          change({ ...filters, address: picked });
        }}
        onRule={(ruleId) => change({ ...filters, ruleId })}
      />
      {olderError !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The older requests were not read"
        >
          {olderError}
        </Callout>
      )}
      {nextBefore !== null && (
        <Button
          size="small"
          icon="arrow-down"
          text="Older"
          onClick={readOlder}
        />
      )}
    </div>
  );
}
