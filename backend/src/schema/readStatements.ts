import type { SchemaColumn, SchemaTable } from './schemaTypes.ts';

const CONSTRAINT =
  /^(?<kind>PRIMARY KEY|UNIQUE|FOREIGN KEY) \((?<columns>[^)]*)\)(?: REFERENCES "?(?<table>\w+)"?)?/;
const COLUMN_REFERENCE = /REFERENCES "?(?<table>\w+)/;
const UNREAD_CONSTRAINT = /^(?:CHECK|CONSTRAINT) /;
const UNIQUE_WORD = /\bUNIQUE\b/;

/**
 * Read one CREATE TABLE statement.
 * @param tableName - the table's name
 * @param body - what the parentheses hold
 * @param options - what follows them
 * @returns the table
 */
export function readTable(
  tableName: string,
  body: string,
  options: string,
): SchemaTable {
  const columns: SchemaColumn[] = [];
  const indexes: string[] = [];
  const keys = new Set<string>();
  const foreignKeys = new Map<string, string>();
  for (const part of splitTopLevel(body)) {
    const constraint = CONSTRAINT.exec(part)?.groups;
    if (constraint) {
      const listed = unquoteList(constraint.columns ?? '');
      if (constraint.kind === 'PRIMARY KEY') {
        for (const name of listed) keys.add(name);
      }
      if (constraint.kind === 'UNIQUE') {
        indexes.push(`unique (${listed.join(', ')})`);
      }
      const first = listed[0] ?? '';
      if (constraint.table !== undefined && !foreignKeys.has(first)) {
        foreignKeys.set(first, constraint.table);
      }
      continue;
    }
    // CHECK and named constraints say nothing the drawing shows.
    if (UNREAD_CONSTRAINT.test(part)) continue;
    const [columnName = '', type = '', ...rest] = part.split(' ');
    const constraints = rest.join(' ');
    columns.push({
      name: unquote(columnName),
      type,
      primaryKey: constraints.includes('PRIMARY KEY'),
      notNull: constraints.includes('NOT NULL'),
      unique: UNIQUE_WORD.test(constraints),
      references: COLUMN_REFERENCE.exec(constraints)?.groups?.table,
    });
  }
  for (const column of columns) {
    if (keys.has(column.name)) column.primaryKey = true;
    column.references ??= foreignKeys.get(column.name);
  }
  const declared: string[] = [];
  for (const option of options.split(',')) {
    const trimmed = option.trim();
    if (trimmed !== '') declared.push(trimmed);
  }
  return {
    name: tableName,
    kind: 'table',
    options: declared,
    columns,
    indexes,
  };
}

/**
 * Read one CREATE VIRTUAL TABLE statement: its columns are the arguments that
 * set no option.
 * @param tableName - the table's name
 * @param moduleName - the module that implements it, e.g. `fts5`
 * @param moduleArguments - what the parentheses hold
 * @returns the virtual table
 */
export function readVirtualTable(
  tableName: string,
  moduleName: string,
  moduleArguments: string,
): SchemaTable {
  const columns: SchemaColumn[] = [];
  for (const argument of splitTopLevel(moduleArguments)) {
    if (argument.includes('=')) continue;
    columns.push(untypedColumn(argument.split(' ', 1)[0] ?? ''));
  }
  return {
    name: tableName,
    kind: 'virtual',
    options: [`USING ${moduleName}`],
    columns,
    indexes: [],
  };
}

/**
 * Read one CREATE VIEW statement.
 * @param viewName - the view's name
 * @param columns - what it selects
 * @param from - the table it reads
 * @returns the view
 */
export function readView(
  viewName: string,
  columns: string,
  from: string | undefined,
): SchemaTable {
  const selected: SchemaColumn[] = [];
  for (const column of columns.split(',')) {
    selected.push(untypedColumn(column));
  }
  return {
    name: viewName,
    kind: 'view',
    options: [],
    columns: selected,
    indexes: [],
    from,
  };
}

/**
 * A column nothing is declared on: a view's, or a virtual table's.
 * @param name - its name, perhaps quoted
 * @returns the column
 */
function untypedColumn(name: string): SchemaColumn {
  return {
    name: unquote(name),
    type: '',
    primaryKey: false,
    notNull: false,
    unique: false,
  };
}

/**
 * A name without its quotes.
 * @param text - the name, perhaps double-quoted, perhaps padded
 * @returns the bare name
 */
function unquote(text: string): string {
  return text.trim().replaceAll('"', '');
}

/**
 * The names of a comma-separated list, without their quotes.
 * @param text - the list
 * @returns its names
 */
function unquoteList(text: string): string[] {
  const names: string[] = [];
  for (const name of text.split(',')) names.push(unquote(name));
  return names;
}

/**
 * Split a list on the commas outside parentheses.
 * @param text - the list
 * @returns its items, trimmed
 */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of text) {
    if (character === '(') depth++;
    if (character === ')') depth--;
    if (character === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += character;
    }
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}
