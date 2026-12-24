/**
 * The usage of a service, month by month, as the routes answer it. The
 * frontend package holds the same file, as it holds `types.ts`.
 */

/**
 * The key of the group that sums every group past the first hundred of a
 * month that has ended.
 */
export const OTHER_KEY = '(other)';

/**
 * What was answered, in counts that add up.
 */
export interface UsageCounts {
  requests: number;
  /**
   * The requests an access rule refused.
   */
  refused: number;
  /**
   * Answered with a status from 400 to 499, refusals included.
   */
  clientErrors: number;
  /**
   * Answered with a status of 500 or more.
   */
  serverErrors: number;
  /**
   * The requests whose time is known: not those read from the access log.
   */
  timed: number;
  /**
   * The time those took, summed, in milliseconds.
   */
  durationMs: number;
  /**
   * The size of the answers that gave one, summed, in bytes.
   */
  bytes: number;
  /**
   * When the last request came, in unix milliseconds.
   */
  lastAt: number;
}

/**
 * A day or a month, UTC.
 */
export interface UsagePeriod extends UsageCounts {
  /**
   * Its start, in unix milliseconds.
   */
  start: number;
  /**
   * The different addresses that sent a request.
   */
  addresses: number;
  /**
   * The visits: an address starts one when it sent nothing for thirty minutes.
   */
  visits: number;
}

/**
 * One value of a dimension, over a month.
 */
export interface UsageGroup extends UsageCounts {
  /**
   * The value; `''` when the requests had none, `OTHER_KEY` for the rest.
   */
  key: string;
}

/**
 * Every month the service answered a request in, the newest first.
 */
export interface UsageResponse {
  months: UsagePeriod[];
}

/**
 * One month. Each list has its hundred busiest values, the busiest first.
 */
export interface UsageMonthResponse {
  month: UsagePeriod;
  /**
   * The days with a request, the oldest first.
   */
  days: UsagePeriod[];
  /**
   * The hours of the day with a request, `00` to `23`, UTC, in that order.
   */
  hours: UsageGroup[];
  /**
   * Each route, followed by its part when it has one.
   */
  routes: UsageGroup[];
  statuses: UsageGroup[];
  /**
   * The requests answered, by where the answer came from.
   */
  sources: UsageGroup[];
  addresses: UsageGroup[];
  /**
   * The programs that sent the requests, as they name themselves.
   */
  agents: UsageGroup[];
  /**
   * The hosts of the pages that sent the requests.
   */
  referrers: UsageGroup[];
}
