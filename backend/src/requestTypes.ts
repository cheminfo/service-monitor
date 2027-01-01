/**
 * The requests a service answered, as the routes answer them. The frontend
 * package holds the same file, as it holds `types.ts`.
 */

/**
 * What became of a request: answered, refused by an address rule, or refused
 * because its sender went past a rate limit.
 */
export type RequestAccess = 'allowed' | 'blocked' | 'limited';

/**
 * Why a request was refused.
 *
 * - `blocked`: the rule naming its address refuses it.
 * - `unlisted`: no rule names its address, and the route refuses everyone
 *   else.
 * - `limit`: its token or its address went past a limit.
 * - `tokenNeeded`: it sent no token, and the line that decides serves only
 *   the holders of one.
 * - `tokenRefused`: its token is not known, has ended, is disabled, or is for
 *   other addresses.
 */
export type RefusalReason =
  'blocked' | 'unlisted' | 'limit' | 'tokenNeeded' | 'tokenRefused';

/**
 * One request the service answered.
 */
export interface RequestEntry {
  /**
   * Grows with every request kept.
   */
  id: number;
  /**
   * When it arrived, in unix milliseconds.
   */
  at: number;
  /**
   * How long the answer took, in milliseconds.
   */
  durationMs: number;
  method: string;
  /**
   * The route that answered, as declared: `/v1/items/:id`.
   */
  route: string;
  /**
   * The part of the route it asked for, such as an algorithm; null when the
   * route has none.
   */
  part: string | null;
  /**
   * The path asked for, without its query.
   */
  path: string;
  status: number;
  /**
   * The client's address, as the server's `trustProxy` reads it.
   */
  address: string;
  /**
   * The access rule that decided on it; null when none did.
   */
  ruleId: number | null;
  /**
   * The label of that rule, and whether it is a token's; null when none
   * decided, or the rule was removed since.
   */
  rule: RequestRule | null;
  access: RequestAccess;
  /**
   * Why it was refused; null when it was served.
   */
  refusal: RefusalReason | null;
  /**
   * Where the answer came from, as the service names it: `cache`, `computed`,
   * the remote service it asked. Null when the service does not say.
   */
  source: string | null;
  /**
   * What the service kept about it, such as its options and timings.
   */
  detail: Record<string, unknown> | null;
  userAgent: string | null;
}

/**
 * The rule that decided on a request, in words.
 */
export interface RequestRule {
  label: string;
  isToken: boolean;
}

/**
 * A page of requests.
 */
export interface RequestsResponse {
  requests: RequestEntry[];
  /**
   * The `before` of the next page, or null when this one is the last.
   */
  nextBefore: number | null;
}

/**
 * How finely a series is cut.
 */
export type RequestBucket = 'hour' | 'day';

/**
 * Counts that add up across a period.
 */
export interface RequestCounts {
  requests: number;
  /**
   * Answered with a status from 400 to 499, refusals included.
   */
  clientErrors: number;
  /**
   * Answered with a status of 500 or more.
   */
  serverErrors: number;
  /**
   * The time every answer took, summed, in milliseconds.
   */
  durationMs: number;
}

/**
 * One value of a dimension, and its counts in the period.
 */
export interface RequestGroup extends RequestCounts {
  /**
   * The source, the access, or the route and its part; `''` for a request
   * whose service named no source.
   */
  key: string;
  /**
   * The requests of each slot, in the slots' order; empty for a dimension
   * read without a series.
   */
  counts: number[];
}

/**
 * A route, or a part of one, and its counts in the period.
 */
export interface RouteGroup extends RequestGroup {
  route: string;
  /**
   * The part; null for the requests that asked for none.
   */
  part: string | null;
  /**
   * The requests answered from each source, by the source's key. A source that
   * answered none is left out.
   */
  answered: Record<string, number>;
}

/**
 * The requests of a period, cut into slots, by source, by route and by
 * access.
 */
export interface RequestStatsResponse {
  /**
   * The first slot's start, in unix milliseconds.
   */
  from: number;
  /**
   * The end of the last slot, in unix milliseconds.
   */
  to: number;
  bucket: RequestBucket;
  /**
   * The start of each slot, in unix milliseconds, UTC.
   */
  slots: number[];
  totals: RequestCounts;
  /**
   * The requests answered, by where the answer came from, with a series.
   */
  bySource: RequestGroup[];
  /**
   * Every request, by whether it was answered, with a series.
   */
  byAccess: RequestGroup[];
  /**
   * Every request, by route and part, with a series. Empty for the statistics of
   * a range, an address, whose counts keep no route.
   */
  byRoute: RouteGroup[];
}

/**
 * An address that sent requests in a period, and the range it falls in.
 */
export interface RequestAddress extends RequestCounts {
  address: string;
  /**
   * The rule naming it the most specifically; null when none but everyone's
   * does.
   */
  ruleId: number | null;
  /**
   * The requests refused by a rule.
   */
  blocked: number;
  /**
   * The requests refused past a rate limit.
   */
  limited: number;
  /**
   * When it last sent one, in unix milliseconds.
   */
  lastAt: number;
}

/**
 * Which rows of a table are read, and in which order.
 */
export interface RowsQuery {
  /**
   * What is searched, as smart-sqlite3-filter reads it: `47.82 refused:>100`.
   * @default undefined — every row
   */
  q?: string;
  /**
   * The column the rows are ordered by.
   * @default undefined — the one the route orders them by
   */
  sort?: string;
  /**
   * @default 'desc'
   */
  order?: 'asc' | 'desc';
  /**
   * The rows skipped before the page.
   * @default 0
   */
  offset?: number;
  /**
   * The most rows answered.
   * @default 50
   */
  limit?: number;
}

/**
 * Where a page stands among the rows that match.
 */
export interface RowsPage {
  /**
   * The rows that match, on every page.
   */
  total: number;
  /**
   * The rows before the page: the last page's when fewer match than asked.
   */
  offset: number;
}

/**
 * A page of the addresses that sent requests in a period.
 */
export interface RequestAddressesResponse extends RowsPage {
  from: number;
  to: number;
  addresses: RequestAddress[];
}
