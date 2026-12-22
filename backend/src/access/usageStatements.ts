import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';

/**
 * A row of `access_usage`, but its key.
 */
export interface UsageRow {
  startedAt: number;
  used: number;
}

/**
 * Prepare the statements of the usage of the limits, once per connection.
 * @param database - the store's connection, its tables migrated
 * @returns them
 */
export function prepareUsageStatements(database: DatabaseSync) {
  return {
    read: new TypedStatement<UsageRow>(
      database.prepare(
        'SELECT startedAt, used FROM access_usage WHERE caller = ? AND windowMs = ?',
      ),
    ),
    // A window stored that had ended is replaced; one that started after ours
    // had ended is left alone.
    add: new TypedStatement<UsageRow>(
      database.prepare(
        `INSERT INTO access_usage (caller, windowMs, startedAt, used)
         VALUES (?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET
           used = CASE
             WHEN startedAt + windowMs <= excluded.startedAt THEN excluded.used
             WHEN excluded.startedAt + windowMs <= startedAt THEN used
             ELSE used + excluded.used END,
           startedAt = CASE
             WHEN startedAt + windowMs <= excluded.startedAt
             THEN excluded.startedAt ELSE startedAt END
         RETURNING startedAt, used`,
      ),
    ),
    prune: new TypedStatement<never>(
      database.prepare(
        'DELETE FROM access_usage WHERE startedAt + windowMs <= ?',
      ),
    ),
  };
}
