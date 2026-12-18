import { HTMLSelect } from '@blueprintjs/core';

import type { RequestAccess } from '../types.ts';

import { groupName } from './period.ts';
import type { RequestFilters } from './requestSearch.ts';

const ANY = '*';

/**
 * What the menus filter, and who is told.
 */
export interface RequestFilterSelectsProps {
  /**
   * The sources the statistics name, `''` for none.
   */
  sources: readonly string[];
  filters: RequestFilters;
  onChange: (filters: RequestFilters) => void;
}

/**
 * The menus that keep the requests of one source, one access decision or one
 * kind of failed answer.
 * @param props - See {@link RequestFilterSelectsProps}.
 * @returns The three menus.
 */
export function RequestFilterSelects(props: RequestFilterSelectsProps) {
  const { sources, filters, onChange } = props;
  return (
    <>
      <HTMLSelect
        minimal
        aria-label="Source"
        value={filters.source ?? ANY}
        onChange={(event) => {
          const { value: picked } = event.currentTarget;
          onChange({ ...filters, source: picked === ANY ? undefined : picked });
        }}
      >
        <option value={ANY}>Every source</option>
        {sources.map((source) => (
          <option key={source} value={source}>
            {groupName(source)}
          </option>
        ))}
      </HTMLSelect>
      <HTMLSelect
        minimal
        aria-label="Access"
        value={filters.access ?? ANY}
        onChange={(event) => {
          const { value: picked } = event.currentTarget;
          onChange({
            ...filters,
            access: picked === ANY ? undefined : (picked as RequestAccess),
          });
        }}
      >
        <option value={ANY}>Served or not</option>
        <option value="allowed">Served</option>
        <option value="limited">Over their limit</option>
        <option value="blocked">Refused</option>
      </HTMLSelect>
      <HTMLSelect
        minimal
        aria-label="Answer"
        value={filters.failed ?? ANY}
        onChange={(event) => {
          const { value: picked } = event.currentTarget;
          onChange({
            ...filters,
            failed:
              picked === ANY ? undefined : (picked as 'client' | 'server'),
          });
        }}
      >
        <option value={ANY}>Every answer</option>
        <option value="client">Client errors (4xx)</option>
        <option value="server">Server errors (5xx)</option>
      </HTMLSelect>
    </>
  );
}
