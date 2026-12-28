import { readTable, readView, readVirtualTable } from './readStatements.ts';
import type { Schema, SchemaTable } from './schemaTypes.ts';

const IF_NOT_EXISTS = '(?:IF NOT EXISTS )?';
const TRIGGER = new RegExp(
  String.raw`CREATE TRIGGER ${IF_NOT_EXISTS}${identifier('name')} \w+ (?:INSERT|UPDATE|DELETE)(?: OF \w+(?: ?, ?\w+)*)? ON ${identifier('table')}.*?\bEND;`,
  'g',
);
const TABLE = new RegExp(
  String.raw`^CREATE TABLE ${IF_NOT_EXISTS}${identifier('name')} ?\((?<body>.*)\)(?<options>.*)$`,
);
const VIRTUAL_TABLE = new RegExp(
  String.raw`^CREATE VIRTUAL TABLE ${IF_NOT_EXISTS}${identifier('name')} USING (?<module>\w+) ?\((?<arguments>.*)\)$`,
);
const INDEX = new RegExp(
  String.raw`^CREATE (?<unique>UNIQUE )?INDEX ${IF_NOT_EXISTS}${identifier('name')} ON ${identifier('table')} ?\((?<columns>[^)]*)\)(?<partial> WHERE .*)?$`,
);
const VIEW = new RegExp(
  `^CREATE VIEW ${IF_NOT_EXISTS}${identifier('name')} AS SELECT (?<columns>.*?) FROM ${identifier('from')}`,
);

/**
 * Read the tables, virtual tables, views, indexes and triggers a schema script
 * declares.
 *
 * Written for the statements SQLite keeps in `sqlite_schema` (see
 * `readSchemaSql`) rather than for SQL at large: one statement per object, and
 * constraints written on the column they belong to or as a table constraint.
 * An index is listed on the table it is on, and a trigger as `name: table`.
 * @param sql - the schema script, each statement ending with a semicolon
 * @returns what it declares, in the order it declares it
 */
export function parseSchema(sql: string): Schema {
  const text = sql.replaceAll(/--[^\n]*/g, '').replaceAll(/\s+/g, ' ');
  const triggers: string[] = [];
  for (const match of text.matchAll(TRIGGER)) {
    triggers.push(`${match.groups?.name ?? ''}: ${match.groups?.table ?? ''}`);
  }

  const tables: SchemaTable[] = [];
  const indexes: Array<{ table: string; text: string }> = [];
  // A trigger's body holds semicolons of its own.
  for (const statement of text.replaceAll(TRIGGER, '').split(';')) {
    const trimmed = statement.trim();
    const table = TABLE.exec(trimmed)?.groups;
    if (table) {
      const name = table.name ?? '';
      // SQLite reserves the prefix for its own tables, `sqlite_sequence` above all.
      if (!name.startsWith('sqlite_')) {
        tables.push(readTable(name, table.body ?? '', table.options ?? ''));
      }
      continue;
    }
    const virtual = VIRTUAL_TABLE.exec(trimmed)?.groups;
    if (virtual) {
      tables.push(
        readVirtualTable(
          virtual.name ?? '',
          virtual.module ?? '',
          virtual.arguments ?? '',
        ),
      );
      continue;
    }
    const index = INDEX.exec(trimmed)?.groups;
    if (index) {
      const unique = index.unique === undefined ? '' : 'unique ';
      const partial = index.partial === undefined ? '' : ' partial';
      indexes.push({
        table: index.table ?? '',
        text: `${unique}${index.name} (${index.columns})${partial}`,
      });
      continue;
    }
    const view = VIEW.exec(trimmed)?.groups;
    if (view) {
      tables.push(readView(view.name ?? '', view.columns ?? '', view.from));
    }
  }

  const byName = new Map<string, SchemaTable>();
  for (const table of tables) {
    if (!byName.has(table.name)) byName.set(table.name, table);
  }
  for (const index of indexes) {
    byName.get(index.table)?.indexes.push(index.text);
  }
  return { tables, triggers };
}

/**
 * A name, bare or double-quoted: SQLite stores a renamed table's name quoted.
 * @param group - the capture group it is read into
 * @returns the pattern
 */
function identifier(group: string): string {
  return String.raw`"?(?<${group}>\w+)"?`;
}
