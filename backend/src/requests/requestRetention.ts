import { setImmediate } from 'node:timers/promises';

import { dayOf } from './requestRows.ts';
import type { RequestStatements } from './requestStatements.ts';
import { DAY, HOUR } from './requestStatistics.ts';

/**
 * How long the requests and their counts are kept.
 */
export interface RequestRetention {
  /**
   * How long a request is kept, in milliseconds.
   * @default 7776000000 — ninety days
   */
  requestsMs?: number;
  /**
   * The most requests kept, whatever their age. Counted by id, so roughly.
   * @default 10000000
   */
  maxRequests?: number;
  /**
   * How long the counts by hour, by address and by rule are kept, in
   * milliseconds.
   * @default undefined — for good
   */
  countsMs?: number;
}

/**
 * How long a request is kept by default, in milliseconds.
 */
export const REQUESTS_MS = 90 * DAY;

const CHUNK = 5000;

/**
 * Delete the requests past their retention, a few thousand at a time,
 * yielding between, and the counts by hour, by address and by rule past theirs,
 * when they have one.
 * @param statements - the store's statements
 * @param now - the current instant, in unix milliseconds
 * @param retention - how long they are kept
 * @returns the requests deleted
 */
export async function pruneRequests(
  statements: RequestStatements,
  now: number,
  retention: RequestRetention,
): Promise<number> {
  const {
    requestsMs = REQUESTS_MS,
    maxRequests = 10_000_000,
    countsMs,
  } = retention;
  let deleted = 0;
  const maxId = statements.maxId.get()?.id ?? null;
  if (maxId !== null) {
    const firstRecent = statements.firstSince.get(now - requestsMs)?.id;
    const below = Math.max(firstRecent ?? maxId + 1, maxId - maxRequests + 1);
    for (;;) {
      const changes = Number(statements.deleteBelow.run(below, CHUNK).changes);
      deleted += changes;
      if (changes < CHUNK) break;
      // eslint-disable-next-line no-await-in-loop -- one chunk at a time, so other writers get the file between them
      await setImmediate();
    }
  }
  if (countsMs !== undefined) {
    const oldest = now - countsMs;
    statements.deleteHoursBefore.run(Math.floor(oldest / HOUR) * HOUR);
    statements.deleteDaysBefore.run(dayOf(oldest));
    statements.deleteRuleDaysBefore.run(dayOf(oldest));
  }
  return deleted;
}
