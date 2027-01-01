import { DatabaseSync } from 'node:sqlite';

import { buildWhere, count, search } from 'smart-sqlite3-filter';

import type { RowsQuery } from '../requestTypes.ts';

/**
 * The most rows answered at once: what an export reads.
 */
export const MAX_ROWS = 50_000;

/**
 * A column rows are searched and ordered by.
 */
export interface RowColumn<T> {
  type: 'TEXT' | 'INTEGER';
  valueOf: (row: T) => string | number;
  /**
   * What orders the rows, when it is not the value itself.
   * @default `valueOf`
   */
  orderOf?: (row: T) => string | number;
}

/**
 * How rows are searched and ordered.
 */
export interface PickOptions<T> {
  /**
   * The columns, by the name a search gives them: letters and digits.
   */
  columns: Readonly<Record<string, RowColumn<T>>>;
  /**
   * The columns searched by a word that names none.
   */
  defaultFields: string[];
  /**
   * Other names of the columns.
   * @default {}
   */
  fieldsAliases?: Record<string, string[]>;
}

/**
 * A page of the rows that match.
 */
export interface PickedRows<T> {
  rows: T[];
  /**
   * The rows that match, on every page.
   */
  total: number;
  /**
   * The rows before the page: those asked, or the last page's when fewer match.
   */
  offset: number;
}

/**
 * Search, order and page rows computed in memory, with the syntax of
 * smart-sqlite3-filter: `47.82 refused:>100`.
 *
 * - Rows that are equal in the column ordered by keep their order.
 * - A query that cannot be read throws an error Fastify answers as a 400.
 * @param rows - the rows, in their default order
 * @param query - what is searched, the order and the page
 * @param options - the columns
 * @returns the page
 */
export function pickRows<T extends object>(
  rows: readonly T[],
  query: RowsQuery,
  options: PickOptions<T>,
): PickedRows<T> {
  const { q = '', sort, order = 'desc', offset = 0, limit = 50 } = query;
  const { columns, defaultFields, fieldsAliases } = options;
  if (sort !== undefined && !Object.hasOwn(columns, sort)) {
    throw badRequest(`There is no column ${sort} to sort by.`);
  }
  const database = new DatabaseSync(':memory:');
  try {
    fill(database, rows, columns, sort);
    const searched = { tableName: 'found', defaultFields, fieldsAliases };
    const text = withAddressField(q);
    try {
      buildWhere(text, database, searched);
    } catch (error: unknown) {
      throw badRequest(error instanceof Error ? error.message : String(error));
    }
    const total = count(text, database, searched);
    const lastPage = Math.max(0, Math.floor((total - 1) / limit) * limit);
    const from = Math.min(offset, lastPage);
    const direction = order === 'asc' ? 'ASC' : 'DESC';
    const found = search(text, database, {
      ...searched,
      columns: ['position'],
      orderBy:
        sort === undefined ? 'position' : `sortedBy ${direction}, position`,
      limit,
      from,
    });
    const picked = new Array<T>(found.length);
    for (let index = 0; index < found.length; index++) {
      picked[index] = rows[Number(found[index]?.position)] as T;
    }
    return { rows: picked, total, offset: from };
  } finally {
    database.close();
  }
}

/**
 * Name the field of an IPv6 address, or of its start, typed alone: its first
 * colon would otherwise end the name of a field.
 * @param text - the search
 * @returns it
 */
function withAddressField(text: string): string {
  return text.replaceAll(
    /(?<=^|\s)[\da-f]*:[\d.:a-f]*(?=\s|$)/gi,
    (address) => `address:${address}`,
  );
}

function fill<T>(
  database: DatabaseSync,
  rows: readonly T[],
  columns: Readonly<Record<string, RowColumn<T>>>,
  sort: string | undefined,
): void {
  const entries = Object.entries(columns);
  let definitions = 'position INTEGER PRIMARY KEY, sortedBy ANY';
  for (const [name, { type }] of entries) definitions += `, ${name} ${type}`;
  database.exec(`CREATE TABLE found (${definitions}) STRICT`);
  const insert = database.prepare(
    `INSERT INTO found VALUES (?, ?${', ?'.repeat(entries.length)})`,
  );
  const sorted = sort === undefined ? undefined : columns[sort];
  const orderOf = sorted?.orderOf ?? sorted?.valueOf;
  const values = new Array<string | number>(entries.length);
  database.exec('BEGIN');
  for (let position = 0; position < rows.length; position++) {
    const row = rows[position] as T;
    for (let index = 0; index < entries.length; index++) {
      values[index] = (entries[index] as (typeof entries)[0])[1].valueOf(row);
    }
    insert.run(position, orderOf?.(row) ?? null, ...values);
  }
  database.exec('COMMIT');
}

function badRequest(message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode: 400 });
}
