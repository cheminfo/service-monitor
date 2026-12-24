import {
  Button,
  Callout,
  InputGroup,
  SegmentedControl,
} from '@blueprintjs/core';
import type { IconName } from '@blueprintjs/icons';
import { useCallback, useState } from 'react';

import type { MonitorClient } from '../apiClient.ts';
import type { RequestEntry } from '../types.ts';

import { RequestFilterSelects } from './RequestFilterSelects.tsx';
import { RequestGrid } from './RequestGrid.tsx';
import { RequestTable } from './RequestTable.tsx';
import type { RequestPicture } from './requestCells.tsx';
import type { RequestFilters } from './requestSearch.ts';
import { messageOf, useLoaded } from './useLoaded.ts';

type RequestLayout = 'table' | 'grid';

const LAYOUTS: Array<{ value: RequestLayout; label: string; icon: IconName }> =
  [
    { value: 'table', label: 'Table', icon: 'th-list' },
    { value: 'grid', label: 'Grid', icon: 'grid-view' },
  ];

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
  /**
   * Draws what a request asked for. When given, a toggle shows the requests
   * as a grid of cards, each with its picture.
   * @default undefined — the requests are a table
   */
  renderPicture?: RequestPicture;
}

/**
 * The latest requests, newest first, filtered by address, source, access and
 * failure, with the older ones a page at a time.
 * @param props - See {@link RequestListProps}.
 * @returns The list.
 */
export function RequestList(props: RequestListProps) {
  const { client, sources, filters, onFiltersChange, now, renderPicture } =
    props;
  const [address, setAddress] = useState(filters.address ?? '');
  const [layout, setLayout] = useState<RequestLayout>('table');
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
  const pickAddress = (picked: string) => {
    setAddress(picked);
    change({ ...filters, address: picked });
  };
  const pickRule = (ruleId: number) => change({ ...filters, ruleId });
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
        {renderPicture !== undefined && (
          <SegmentedControl
            className="monitor-filters__layout"
            size="small"
            aria-label="Show the requests as"
            options={LAYOUTS}
            value={layout}
            onValueChange={(value) => setLayout(value as RequestLayout)}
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
      {renderPicture !== undefined && layout === 'grid' ? (
        <RequestGrid
          requests={requests}
          now={now}
          renderPicture={renderPicture}
          onAddress={pickAddress}
          onRule={pickRule}
        />
      ) : (
        <RequestTable
          requests={requests}
          now={now}
          onAddress={pickAddress}
          onRule={pickRule}
        />
      )}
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
