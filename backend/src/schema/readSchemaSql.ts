import type { DatabaseSync } from 'node:sqlite';

/**
 * One statement SQLite keeps in `sqlite_schema`.
 */
export interface SchemaStatement {
  /** The name of the table, view, index or trigger it creates. */
  name: string;
  /**
   * The table it belongs to: its own for a table or a view, the one it is on
   * for an index or a trigger.
   */
  tableName: string;
  /** The statement as SQLite keeps it, without a closing semicolon. */
  sql: string;
}

/**
 * What to leave out when reading the statements of a database.
 */
export interface ReadSchemaOptions {
  /**
   * The tables the migrations tool records its runs in, left out with their
   * indexes and triggers. Postgrator's default is `schemaversion`.
   * @default ['schemaversion']
   */
  ignoredTables?: readonly string[];
}

// The tables SQLite keeps behind a virtual table are the module's, not the
// host's to draw: `entry_names_data`, `entry_names_idx` and the like.
const STATEMENTS = `
  SELECT name, tbl_name AS tableName, sql FROM sqlite_schema
  WHERE sql IS NOT NULL
    AND name NOT LIKE 'sqlite!_%' ESCAPE '!'
    AND tbl_name NOT IN (
      SELECT name FROM pragma_table_list
      WHERE schema = 'main' AND type = 'shadow'
    )
  ORDER BY rowid`;

/**
 * The statements that create a database, in the order SQLite keeps them: what
 * `parseSchema` reads, once each ends with a semicolon.
 *
 * SQLite's own tables (`sqlite_sequence`, `sqlite_stat1`), the shadow tables
 * behind a virtual table and the migrations tool's record are left out: none
 * of them is the host's to draw.
 * @param database - the connection to read, usually a scratch database in
 * memory the migrations ran on
 * @param options - what else to leave out
 * @returns the statements, each ending with a semicolon, one per line
 */
export function readSchemaSql(
  database: DatabaseSync,
  options: ReadSchemaOptions = {},
): string {
  const lines: string[] = [];
  for (const { sql } of readSchemaStatements(database, options)) {
    lines.push(`${sql};`);
  }
  return lines.join('\n');
}

/**
 * The statements that create a database, one by one, with the table each
 * belongs to: a host that draws the tables of several owners in frames of
 * their own sorts them by `tableName`.
 * @param database - the connection to read
 * @param options - what to leave out
 * @returns the statements, in the order SQLite keeps them
 */
export function readSchemaStatements(
  database: DatabaseSync,
  options: ReadSchemaOptions = {},
): SchemaStatement[] {
  const { ignoredTables = ['schemaversion'] } = options;
  const ignored = new Set(ignoredTables);
  const rows = database.prepare(STATEMENTS).all() as Array<{
    name: string;
    tableName: string;
    sql: string;
  }>;
  const statements: SchemaStatement[] = [];
  for (const row of rows) {
    if (ignored.has(row.tableName)) continue;
    statements.push({ name: row.name, tableName: row.tableName, sql: row.sql });
  }
  return statements;
}
