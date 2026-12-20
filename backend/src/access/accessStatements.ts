import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';
import type {
  AccessHost,
  AccessRule,
  AccessSettings,
  GuardedRoute,
} from '../types.ts';

/**
 * A row of `access_rules`.
 */
export interface RuleRow extends Omit<AccessRule, 'addresses' | 'routes'> {
  /**
   * JSON, the ranges and host names.
   */
  addresses: string;
  /**
   * JSON, what is allowed on each route.
   */
  routes: string;
  hash: string | null;
}

/**
 * A row of `access_hosts`.
 */
interface HostRow extends Omit<AccessHost, 'addresses'> {
  /**
   * JSON, the addresses.
   */
  addresses: string;
}

/**
 * A row of `access_routes`.
 */
interface RouteRow {
  route: string;
  /**
   * `''` for the route itself.
   */
  part: string;
  needsToken: 0 | 1;
}

/**
 * A row of `access_settings`, its `partName` being `''` for none.
 */
type SettingsRow = AccessSettings & { partName: string };

/**
 * What a refused client is told when neither the host nor the operator wrote
 * anything.
 */
export const DEFAULT_REFUSAL_MESSAGE =
  'To use this service more, ask its operator.';

const RULE_COLUMNS = `id, kind, label, addresses, routes, limitScope, hash,
  hint, note, expiresAt, createdAt, updatedAt, changedBy`;

/**
 * Prepare the statements of the access rules, once per connection.
 * @param database - the store's connection, its tables migrated
 * @returns them
 */
export function prepareAccessStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  return {
    rules: prepare<RuleRow>(
      `SELECT ${RULE_COLUMNS} FROM access_rules
       ORDER BY kind = 'token', kind = 'addresses', label, id`,
    ),
    ruleById: prepare<RuleRow>(
      `SELECT ${RULE_COLUMNS} FROM access_rules WHERE id = ?`,
    ),
    insertRule: prepare<RuleRow>(
      `INSERT INTO access_rules (kind, label, addresses, routes, limitScope,
         note, expiresAt, updatedAt, changedBy, hash, hint, createdAt)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?8)
       RETURNING ${RULE_COLUMNS}`,
    ),
    updateRule: prepare<RuleRow>(
      `UPDATE access_rules SET label = ?2, addresses = ?3, routes = ?4,
         limitScope = ?5, note = ?6, expiresAt = ?7, updatedAt = ?8,
         changedBy = ?9
       WHERE kind = ?1 AND id = ?10 RETURNING ${RULE_COLUMNS}`,
    ),
    removeRule: prepare<never>(
      "DELETE FROM access_rules WHERE id = ? AND kind != 'everyone'",
    ),
    routes: prepare<RouteRow>(
      'SELECT route, part, needsToken FROM access_routes ORDER BY route, part',
    ),
    declareRoute: prepare<never>(
      `INSERT INTO access_routes (route, part, needsToken) VALUES (?, ?, ?)
       ON CONFLICT DO UPDATE SET needsToken = excluded.needsToken
       WHERE needsToken != excluded.needsToken`,
    ),
    hosts: prepare<HostRow>(
      'SELECT host, addresses, checkedAt, error FROM access_hosts ORDER BY host',
    ),
    writeHost: prepare<never>(
      `INSERT INTO access_hosts (host, addresses, checkedAt, error)
       VALUES (?, coalesce(?, '[]'), ?, ?)
       ON CONFLICT DO UPDATE SET
         addresses = iif(excluded.error IS NULL, excluded.addresses, addresses),
         checkedAt = excluded.checkedAt, error = excluded.error`,
    ),
    keepHosts: prepare<never>(
      `DELETE FROM access_hosts
       WHERE host NOT IN (SELECT value FROM json_each(?))`,
    ),
    settings: prepare<SettingsRow>(
      `SELECT refusalMessage, defaultRefusalMessage, partName, updatedAt,
         changedBy
       FROM access_settings WHERE id = 1`,
    ),
    writeSettings: prepare<never>(
      `UPDATE access_settings
       SET refusalMessage = ?, updatedAt = ?, changedBy = ? WHERE id = 1`,
    ),
    declareRefusalMessage: prepare<never>(
      `UPDATE access_settings SET defaultRefusalMessage = ?1
       WHERE id = 1 AND defaultRefusalMessage != ?1`,
    ),
    declarePartName: prepare<never>(
      `UPDATE access_settings SET partName = ?1
       WHERE id = 1 AND partName != ?1`,
    ),
    // Untouched: never seeded, and no operator ever wrote a rule.
    claimSeeding: prepare<never>(
      `UPDATE access_settings SET seededAt = ?
       WHERE id = 1 AND seededAt IS NULL AND NOT EXISTS (
         SELECT 1 FROM access_rules WHERE updatedAt IS NOT NULL)`,
    ),
  };
}

/**
 * The statements `prepareAccessStatements` prepares.
 */
export type AccessStatements = ReturnType<typeof prepareAccessStatements>;

/**
 * A rule as the routes answer it, without its hash.
 * @param row - the row
 * @returns the rule
 */
export function ruleOf(row: RuleRow): AccessRule {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    addresses: JSON.parse(row.addresses) as string[],
    hint: row.hint,
    routes: JSON.parse(row.routes) as AccessRule['routes'],
    limitScope: row.limitScope,
    note: row.note,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    changedBy: row.changedBy,
  };
}

/**
 * A guarded route as the routes answer it.
 * @param row - the row
 * @returns the route, or the part
 */
export function guardedRouteOf(row: RouteRow): GuardedRoute {
  const { route, part, needsToken } = row;
  return { route, part: part || null, needsToken: needsToken === 1 };
}

/**
 * A host name as the routes answer it.
 * @param row - the row
 * @returns the host name and its addresses
 */
export function hostOf(row: HostRow): AccessHost {
  return {
    host: row.host,
    addresses: JSON.parse(row.addresses) as string[],
    checkedAt: row.checkedAt,
    error: row.error,
  };
}
