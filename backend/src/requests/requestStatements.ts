import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';

/**
 * A request as the recorder writes it.
 */
export interface RequestRow {
  at: number;
  durationMs: number;
  method: string;
  route: string;
  /**
   * `''` when the request asked for no part of its route.
   */
  part: string;
  path: string;
  status: number;
  address: string;
  ruleId: number | null;
  access: string;
  refusal: string | null;
  /**
   * `''` when the service named no source.
   */
  source: string;
  /**
   * JSON, or null.
   */
  detail: string | null;
  userAgent: string | null;
}

/**
 * A row of `requests`.
 */
export interface StoredRequestRow extends RequestRow {
  id: number;
}

/**
 * Counts summed over rows of `request_hours` or `request_address_days`.
 */
export interface CountsRow {
  requests: number;
  clientErrors: number;
  serverErrors: number;
  durationMs: number;
}

/**
 * A row of `request_hours`.
 */
export interface HourRow extends CountsRow {
  hour: number;
  route: string;
  part: string;
  source: string;
  access: string;
}

/**
 * A row of `request_address_days`.
 */
export interface AddressDayRow extends CountsRow {
  day: number;
  address: string;
  source: string;
  access: string;
  lastAt: number;
}

/**
 * The requests of an address over several days, summed.
 */
export interface AddressTotalRow extends CountsRow {
  address: string;
  blocked: number;
  limited: number;
  lastAt: number;
}

/**
 * A row of `request_rule_days`, its address left out.
 */
export interface RuleDayRow extends CountsRow {
  day: number;
  source: string;
  access: string;
}

/**
 * The requests of an address a rule decided over several days, summed.
 */
export interface RuleTotalRow extends AddressTotalRow {
  ruleId: number;
}

/**
 * The columns of `requests`, in the order `insert` binds them.
 */
export const REQUEST_COLUMNS = `id, at, durationMs, method, route, part,
  path, status, address, ruleId, access, refusal, source, detail,
  userAgent`;

const TOTALS = `sum(requests) AS requests, sum(clientErrors) AS clientErrors,
    sum(serverErrors) AS serverErrors, sum(durationMs) AS durationMs,
    sum(CASE WHEN access = 'blocked' THEN requests ELSE 0 END) AS blocked,
    sum(CASE WHEN access = 'limited' THEN requests ELSE 0 END) AS limited,
    max(lastAt) AS lastAt`;

const ADDRESS_TOTALS = `SELECT address, ${TOTALS}
  FROM request_address_days WHERE day >= ? AND day < ?
  GROUP BY address`;

/**
 * The statements of the requests and their counts, prepared once.
 * @param database - the store's connection
 * @returns them, by what they do
 */
export function prepareRequestStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  return {
    insert: prepare<never>(
      `INSERT INTO requests (at, durationMs, method, route, part, path,
         status, address, ruleId, access, refusal, source, detail, userAgent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    hours: prepare<HourRow>(
      `SELECT hour, route, part, source, access, requests, clientErrors,
         serverErrors, durationMs
       FROM request_hours WHERE hour >= ? AND hour < ?`,
    ),
    addressDays: prepare<AddressDayRow>(
      `SELECT day, address, source, access, requests, clientErrors,
         serverErrors, durationMs, lastAt
       FROM request_address_days WHERE day >= ? AND day < ?`,
    ),
    addressAccess: prepare<{ day: number; access: string; requests: number }>(
      `SELECT day, access, sum(requests) AS requests
       FROM request_address_days WHERE address = ? AND day >= ?
       GROUP BY day, access`,
    ),
    busiestAddresses: prepare<AddressTotalRow>(
      `${ADDRESS_TOTALS} ORDER BY requests DESC, address LIMIT ?`,
    ),
    addressTotals: prepare<AddressTotalRow>(ADDRESS_TOTALS),
    ruleDays: prepare<RuleDayRow>(
      `SELECT day, source, access, requests, clientErrors, serverErrors,
         durationMs
       FROM request_rule_days WHERE day >= ? AND day < ? AND ruleId = ?`,
    ),
    ruleTotals: prepare<RuleTotalRow>(
      `SELECT ruleId, address, ${TOTALS}
       FROM request_rule_days WHERE day >= ? AND day < ?
       GROUP BY ruleId, address`,
    ),
    maxId: prepare<{ id: number | null }>('SELECT max(id) AS id FROM requests'),
    firstSince: prepare<{ id: number }>(
      'SELECT id FROM requests WHERE at >= ? ORDER BY at LIMIT 1',
    ),
    deleteBelow: prepare<never>(
      `DELETE FROM requests WHERE id IN
         (SELECT id FROM requests WHERE id < ? ORDER BY id LIMIT ?)`,
    ),
    deleteHoursBefore: prepare<never>(
      'DELETE FROM request_hours WHERE hour < ?',
    ),
    deleteDaysBefore: prepare<never>(
      'DELETE FROM request_address_days WHERE day < ?',
    ),
    deleteRuleDaysBefore: prepare<never>(
      'DELETE FROM request_rule_days WHERE day < ?',
    ),
  };
}

/**
 * The statements `prepareRequestStatements` prepares.
 */
export type RequestStatements = ReturnType<typeof prepareRequestStatements>;
