import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';
import type { AccessRange, AccessSettings } from '../types.ts';

/**
 * A row of `access_ranges`.
 */
export interface RangeRow {
  id: number;
  cidr: string;
  label: string;
  policy: string;
  limitRequests: number | null;
  limitWindowMs: number | null;
  limitScope: string | null;
  note: string;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  changedBy: string | null;
}

/**
 * The row of `access_settings`.
 */
export interface SettingsRow {
  mode: string;
  defaultLimitRequests: number | null;
  defaultLimitWindowMs: number | null;
  updatedAt: number | null;
  changedBy: string | null;
}

const RANGE_COLUMNS = `id, cidr, label, policy, limitRequests, limitWindowMs,
  limitScope, note, expiresAt, createdAt, updatedAt, changedBy`;

/**
 * Prepare the statements of the access rules, once per connection.
 * @param database - the store's connection, its tables migrated
 * @returns them
 */
export function prepareAccessStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  return {
    list: prepare<RangeRow>(
      `SELECT ${RANGE_COLUMNS} FROM access_ranges ORDER BY cidr`,
    ),
    byId: prepare<RangeRow>(
      `SELECT ${RANGE_COLUMNS} FROM access_ranges WHERE id = ?`,
    ),
    idOfCidr: prepare<{ id: number }>(
      'SELECT id FROM access_ranges WHERE cidr = ?',
    ),
    insert: prepare<RangeRow>(
      `INSERT INTO access_ranges (cidr, label, policy, limitRequests,
         limitWindowMs, limitScope, note, expiresAt, updatedAt, changedBy,
         createdAt)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?9)
       RETURNING ${RANGE_COLUMNS}`,
    ),
    update: prepare<RangeRow>(
      `UPDATE access_ranges SET cidr = ?1, label = ?2, policy = ?3,
         limitRequests = ?4, limitWindowMs = ?5, limitScope = ?6, note = ?7,
         expiresAt = ?8, updatedAt = ?9, changedBy = ?10
       WHERE id = ?11 RETURNING ${RANGE_COLUMNS}`,
    ),
    remove: prepare<never>('DELETE FROM access_ranges WHERE id = ?'),
    settings: prepare<SettingsRow>(
      `SELECT mode, defaultLimitRequests, defaultLimitWindowMs, updatedAt,
         changedBy FROM access_settings WHERE id = 1`,
    ),
    writeSettings: prepare<never>(
      `UPDATE access_settings SET mode = ?, defaultLimitRequests = ?,
         defaultLimitWindowMs = ?, updatedAt = ?, changedBy = ?
       WHERE id = 1`,
    ),
  };
}

/**
 * A range as the routes answer it.
 * @param row - the row
 * @returns the range
 */
export function rangeOf(row: RangeRow): AccessRange {
  return {
    id: row.id,
    cidr: row.cidr,
    label: row.label,
    policy: row.policy as AccessRange['policy'],
    limit:
      row.limitRequests === null || row.limitWindowMs === null
        ? null
        : {
            requests: row.limitRequests,
            windowMs: row.limitWindowMs,
            scope: (row.limitScope ?? 'address') as 'address' | 'range',
          },
    note: row.note,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    changedBy: row.changedBy,
  };
}

/**
 * The settings as the routes answer them.
 * @param row - the row
 * @returns the settings
 */
export function settingsOf(row: SettingsRow): AccessSettings {
  return {
    mode: row.mode as AccessSettings['mode'],
    defaultLimit:
      row.defaultLimitRequests === null || row.defaultLimitWindowMs === null
        ? null
        : {
            requests: row.defaultLimitRequests,
            windowMs: row.defaultLimitWindowMs,
            scope: 'address',
          },
    updatedAt: row.updatedAt,
    changedBy: row.changedBy,
  };
}
