/**
 * The shapes of the refused requests the routes answer. The frontend package
 * holds the same file.
 */

import type { RefusalReason, RequestBucket, RowsPage } from './requestTypes.ts';

/**
 * The requests refused for one reason, with a series.
 */
export interface RefusalGroup {
  key: RefusalReason;
  requests: number;
  /**
   * The requests of each slot, in the slots' order.
   */
  counts: number[];
}

/**
 * An address refused in a period.
 */
export interface RefusedAddress {
  address: string;
  /**
   * The rule naming it the most specifically; null when none but everyone's
   * does.
   */
  ruleId: number | null;
  /**
   * Its requests refused.
   */
  refused: number;
  /**
   * Its requests refused, by reason; a reason that never applied is absent.
   */
  byRefusal: Partial<Record<RefusalReason, number>>;
  /**
   * Its requests served, in the days the period touches.
   */
  served: number;
  /**
   * The most requests refused in one hour.
   */
  busiestHour: number;
  /**
   * When it was first and last refused in the period, in unix milliseconds.
   */
  firstAt: number;
  lastAt: number;
}

/**
 * The requests refused in a period, by reason and by address.
 */
export interface RefusalsResponse extends RowsPage {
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
  totals: {
    requests: number;
    /**
     * The addresses refused at least once.
     */
    addresses: number;
  };
  byRefusal: RefusalGroup[];
  /**
   * A page of the addresses refused, `total` and `offset` being theirs.
   */
  addresses: RefusedAddress[];
}
