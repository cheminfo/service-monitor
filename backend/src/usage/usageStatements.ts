import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';
import type { UsageGroup, UsagePeriod } from '../usageTypes.ts';

import type { UsageDimension } from './foldUsage.ts';

const COUNTS = `requests, refused, clientErrors, serverErrors, timed,
  durationMs, bytes, lastAt`;

const ADDED = `ON CONFLICT DO UPDATE SET
  requests = requests + excluded.requests,
  refused = refused + excluded.refused,
  clientErrors = clientErrors + excluded.clientErrors,
  serverErrors = serverErrors + excluded.serverErrors,
  timed = timed + excluded.timed,
  durationMs = durationMs + excluded.durationMs,
  bytes = bytes + excluded.bytes,
  addresses = addresses + excluded.addresses,
  visits = visits + excluded.visits,
  lastAt = max(lastAt, excluded.lastAt)`;

/**
 * The statements of the usage, prepared once.
 * @param database - the store's connection
 * @returns them, by what they do
 */
export function prepareUsageStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  return {
    add: prepare<never>(
      `INSERT INTO usage_counts VALUES
         (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ${ADDED}`,
    ),
    recorded: visitorStatements(database, 'usage_visitors'),
    restored: visitorStatements(database, 'restored_visitors'),
    isRestoring: prepare<{ id: number }>(
      `SELECT id FROM request_restore
       WHERE until IS NOT NULL AND finishedAt IS NULL`,
    ),
    forget: prepare<never>(
      `DELETE FROM usage_visitors WHERE address IN
         (SELECT address FROM usage_visitors WHERE lastAt < ? LIMIT ?)`,
    ),
    months: prepare<UsagePeriod>(
      `SELECT start, ${COUNTS}, addresses, visits FROM usage_counts
       WHERE period = 'month' AND dimension = 'total' ORDER BY start DESC`,
    ),
    month: prepare<UsagePeriod>(
      `SELECT start, ${COUNTS}, addresses, visits FROM usage_counts
       WHERE period = 'month' AND dimension = 'total' AND start = ?`,
    ),
    days: prepare<UsagePeriod>(
      `SELECT start, ${COUNTS}, addresses, visits FROM usage_counts
       WHERE period = 'day' AND dimension = 'total' AND start >= ? AND start < ?
       ORDER BY start`,
    ),
    hours: prepare<UsageGroup>(
      `SELECT key, ${COUNTS} FROM usage_counts
       WHERE period = 'month' AND start = ? AND dimension = 'hour'
       ORDER BY key`,
    ),
    groups: prepare<UsageGroup>(
      `SELECT key, ${COUNTS} FROM usage_counts
       WHERE period = 'month' AND start = ? AND dimension = ?
       ORDER BY key = ?, requests DESC, key LIMIT ?`,
    ),
    crowded: prepare<{ start: number; dimension: UsageDimension }>(
      `SELECT start, dimension FROM usage_counts
       WHERE period = 'month' AND start < ?
       GROUP BY start, dimension HAVING count(*) > ?`,
    ),
    quietest: prepare<{ key: string }>(
      `SELECT key FROM usage_counts
       WHERE period = 'month' AND start = ? AND dimension = ? AND key != ?
       ORDER BY requests DESC, key LIMIT -1 OFFSET ?`,
    ),
    merge: prepare<never>(
      `INSERT INTO usage_counts
       SELECT period, start, dimension, ?, requests, refused, clientErrors,
         serverErrors, timed, durationMs, bytes, addresses, visits, lastAt
       FROM usage_counts
       WHERE period = 'month' AND start = ? AND dimension = ? AND key = ?
       ${ADDED}`,
    ),
    remove: prepare<never>(
      `DELETE FROM usage_counts
       WHERE period = 'month' AND start = ? AND dimension = ? AND key = ?`,
    ),
  };
}

/**
 * The statements `prepareUsageStatements` prepares.
 */
export type UsageStatements = ReturnType<typeof prepareUsageStatements>;

/**
 * The statements of a table of visitors.
 * @param database - the store's connection
 * @param table - its name
 * @returns them, by what they do
 */
function visitorStatements(
  database: DatabaseSync,
  table: 'usage_visitors' | 'restored_visitors',
) {
  return {
    find: new TypedStatement<{ lastAt: number }>(
      database.prepare(`SELECT lastAt FROM ${table} WHERE address = ?`),
    ),
    see: new TypedStatement<never>(
      database.prepare(
        `INSERT INTO ${table} VALUES (?, ?)
         ON CONFLICT DO UPDATE SET lastAt = max(lastAt, excluded.lastAt)`,
      ),
    ),
  };
}
