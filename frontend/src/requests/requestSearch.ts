import type { RequestAccess, RequestBucket } from '../types.ts';

/**
 * Which requests a page holds.
 */
export interface RequestFilters {
  /**
   * @default undefined — every address
   */
  address?: string;
  /**
   * Only those this access rule decided on.
   * @default undefined — every one
   */
  ruleId?: number;
  /**
   * @default undefined — every route
   */
  route?: string;
  /**
   * The part of the route, `''` for the requests that asked for none.
   * @default undefined — every part
   */
  part?: string;
  /**
   * `''` for the requests whose service named no source.
   * @default undefined — every source
   */
  source?: string;
  /**
   * @default undefined — allowed, blocked and limited alike
   */
  access?: RequestAccess;
  /**
   * Only the answers with a status from 400 (`client`) or from 500 (`server`).
   * @default undefined — every answer
   */
  failed?: 'client' | 'server';
  /**
   * The requests older than this id.
   * @default undefined — from the newest
   */
  before?: number;
  /**
   * @default 100
   */
  limit?: number;
}

/**
 * Which statistics a reader asks for.
 */
export interface RequestStatsQuery {
  /**
   * The start, in unix milliseconds.
   * @default undefined — a day before `to`
   */
  from?: number;
  /**
   * The end, in unix milliseconds.
   * @default undefined — now
   */
  to?: number;
  /**
   * @default undefined — by the hour up to a week, by the day past it
   */
  bucket?: RequestBucket;
  /**
   * Only the requests of this route.
   * @default undefined
   */
  route?: string;
  /**
   * Only those this access rule decided on, by the day.
   * @default undefined
   */
  ruleId?: number;
  /**
   * Only this address, by the day.
   * @default undefined
   */
  address?: string;
}

/**
 * Which refusals a reader asks for.
 */
export interface RefusalsQuery extends Pick<
  RequestStatsQuery,
  'from' | 'to' | 'bucket'
> {
  /**
   * Only this address.
   * @default undefined
   */
  address?: string;
  /**
   * The most addresses listed, the most refused first.
   * @default 50
   */
  limit?: number;
}

/**
 * A query with every value set written, and nothing written that is unset.
 * @param values - the values, by their name in the query
 * @returns the query, without its `?`
 */
export function searchOf(
  values: Readonly<Record<string, string | number | undefined>>,
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') query.set(name, String(value));
  }
  return query.toString();
}

/**
 * The query of `GET /requests`. A source or a part of `''` is written, since
 * it names the requests without one.
 * @param filters - which requests
 * @returns the query, without its `?`
 */
export function requestsSearch(filters: RequestFilters): string {
  const { source, part, ...rest } = filters;
  const query = new URLSearchParams(searchOf(rest));
  if (part !== undefined) query.set('part', part);
  if (source !== undefined) query.set('source', source);
  return query.toString();
}
