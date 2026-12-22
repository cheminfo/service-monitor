import type { SQLInputValue } from 'node:sqlite';

import type {
  RefusalReason,
  RequestAccess,
  RequestEntry,
} from '../requestTypes.ts';

import type { StoredRequestRow } from './requestStatements.ts';
import { DAY } from './requestStatistics.ts';

/**
 * Which requests a page holds.
 */
export interface RequestQuery {
  /**
   * The requests older than this id.
   * @default undefined — from the newest
   */
  before?: number;
  /**
   * @default 100
   */
  limit?: number;
  /**
   * @default undefined — every one
   */
  address?: string;
  /**
   * Only those this access rule decided on.
   * @default undefined — every one
   */
  ruleId?: number;
  /**
   * @default undefined — every one
   */
  route?: string;
  /**
   * `''` for the requests that asked for no part of their route.
   * @default undefined — every one
   */
  part?: string;
  /**
   * `''` for the requests whose service named no source.
   * @default undefined — every one
   */
  source?: string;
  /**
   * @default undefined — every one
   */
  access?: RequestAccess;
  /**
   * Only the answers with a status from 400 (`client`) or from 500 (`server`).
   * @default undefined — every one
   */
  failed?: 'client' | 'server';
}

const MAX_LIMIT = 500;

/**
 * The `WHERE` clause and the parameters of a page of requests.
 * @param query - which requests
 * @returns the clause (empty when every request qualifies), its parameters, and the page's size
 */
export function pageFilter(query: RequestQuery): {
  where: string;
  params: SQLInputValue[];
  limit: number;
} {
  const limit = Math.min(Math.max(1, query.limit ?? 100), MAX_LIMIT);
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  const equal = (column: string, value: string | number | undefined) => {
    if (value === undefined) return;
    conditions.push(`${column} = ?`);
    params.push(value);
  };
  equal('address', query.address);
  equal('ruleId', query.ruleId);
  equal('route', query.route);
  equal('part', query.part);
  equal('source', query.source);
  equal('access', query.access);
  if (query.failed === 'client') {
    conditions.push('status >= 400 AND status < 500');
  } else if (query.failed === 'server') {
    conditions.push('status >= 500');
  }
  if (query.before !== undefined) {
    conditions.push('id < ?');
    params.push(query.before);
  }
  const where =
    conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`;
  return { where, params, limit };
}

/**
 * Rows as plain objects: `node:sqlite` answers objects without a prototype,
 * whose properties are slow to read.
 * @param rows - the rows
 * @returns them, copied
 */
export function plain<T extends object>(rows: T[]): T[] {
  const copies = new Array<T>(rows.length);
  for (let index = 0; index < rows.length; index++) {
    copies[index] = { ...(rows[index] as T) };
  }
  return copies;
}

/**
 * The start of the day an instant falls in, UTC.
 * @param time - the instant, in unix milliseconds
 * @returns the day's start
 */
export function dayOf(time: number): number {
  return Math.floor(time / DAY) * DAY;
}

/**
 * A request as the routes answer it, without the words of its rule.
 * @param row - the row
 * @returns the request
 */
export function entryOf(row: StoredRequestRow): RequestEntry {
  return {
    id: row.id,
    at: row.at,
    durationMs: row.durationMs,
    method: row.method,
    route: row.route,
    part: row.part || null,
    path: row.path,
    status: row.status,
    address: row.address,
    ruleId: row.ruleId,
    rule: null,
    access: row.access as RequestAccess,
    refusal: row.refusal as RefusalReason | null,
    source: row.source === '' ? null : row.source,
    detail:
      row.detail === null
        ? null
        : (JSON.parse(row.detail) as Record<string, unknown>),
    userAgent: row.userAgent,
  };
}
