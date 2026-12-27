/**
 * The statistics a site shows its client, as the routes answer them: how much
 * the service is used, and nothing about who used it, what was refused, or how
 * the server is doing. The frontend package holds the same file, as it holds
 * `types.ts`.
 */

/**
 * A day or a month, UTC.
 */
export interface StatisticsPeriod {
  /**
   * Its start, in unix milliseconds.
   */
  start: number;
  /**
   * The visits: an address starts one when it sent nothing for thirty minutes.
   */
  visits: number;
  /**
   * The different addresses that sent a request.
   */
  visitors: number;
  /**
   * The requests an access rule let through.
   */
  requests: number;
}

/**
 * The requests of a month that share a route or an hour.
 */
export interface StatisticsGroup {
  /**
   * The route, followed by its part when it has one, or the hour, `00` to `23`.
   */
  key: string;
  requests: number;
}

/**
 * Every month the service answered a request in, the newest first.
 */
export interface StatisticsResponse {
  months: StatisticsPeriod[];
}

/**
 * One month.
 */
export interface StatisticsMonthResponse {
  month: StatisticsPeriod;
  /**
   * The days with a request, the oldest first.
   */
  days: StatisticsPeriod[];
  /**
   * The hours of the day with a request, UTC, in their order.
   */
  hours: StatisticsGroup[];
  /**
   * The busiest routes, the busiest first.
   */
  routes: StatisticsGroup[];
}
