import { expect, test } from 'vitest';

import { parseSchema } from '../schema/parseSchema.ts';
import type { SchemaColumn } from '../schema/schemaTypes.ts';

/**
 * A table's column as the parser reads it.
 * @param name - its name
 * @param type - its declared type
 * @param flags - what is declared on it
 * @returns the column
 */
function column(
  name: string,
  type: string,
  flags: Partial<SchemaColumn> = {},
): SchemaColumn {
  return {
    name,
    type,
    primaryKey: false,
    notNull: false,
    unique: false,
    references: undefined,
    ...flags,
  };
}

/**
 * The column of a view or a virtual table: nothing is declared on it.
 * @param name - its name
 * @returns the column
 */
function untyped(name: string): SchemaColumn {
  return { name, type: '', primaryKey: false, notNull: false, unique: false };
}

test('the statements SQLite keeps in sqlite_schema are read', () => {
  // No IF NOT EXISTS, a name quoted by a rename, constraints written as table
  // constraints, an index before its table, a trigger written without IF NOT
  // EXISTS: what `sqlite_schema` holds once a table has been swapped in.
  const schema = parseSchema(`
CREATE UNIQUE INDEX idx_fingerprints_entry
  ON fingerprints (entry_id);
CREATE TABLE "fingerprints" (
  mw        REAL    NOT NULL,
  entry_id  INTEGER NOT NULL,
  PRIMARY KEY (mw, entry_id)
) WITHOUT ROWID;
CREATE TABLE hashes (
  entry_id   INTEGER PRIMARY KEY,
  hash       INTEGER,
  applied_at TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (hash, applied_at),
  FOREIGN KEY (hash) REFERENCES "fingerprints" (entry_id),
  CHECK (hash <> 0)
);
CREATE INDEX idx_hashes ON hashes (hash) WHERE hash IS NOT NULL;
CREATE VIEW listed AS SELECT entry_id, "hash" FROM "hashes" WHERE hash > 0;
CREATE TRIGGER fingerprints_append
AFTER INSERT ON fingerprints
BEGIN
  INSERT OR REPLACE INTO hashes (entry_id) VALUES (NEW.entry_id);
END;
`);

  expect(schema).toStrictEqual({
    tables: [
      {
        name: 'fingerprints',
        kind: 'table',
        options: ['WITHOUT ROWID'],
        columns: [
          column('mw', 'REAL', { primaryKey: true, notNull: true }),
          column('entry_id', 'INTEGER', { primaryKey: true, notNull: true }),
        ],
        indexes: ['unique idx_fingerprints_entry (entry_id)'],
      },
      {
        name: 'hashes',
        kind: 'table',
        options: [],
        columns: [
          column('entry_id', 'INTEGER', { primaryKey: true }),
          column('hash', 'INTEGER', { references: 'fingerprints' }),
          column('applied_at', 'TEXT', { notNull: true }),
        ],
        indexes: ['unique (hash, applied_at)', 'idx_hashes (hash) partial'],
      },
      {
        name: 'listed',
        kind: 'view',
        options: [],
        columns: [untyped('entry_id'), untyped('hash')],
        indexes: [],
        from: 'hashes',
      },
    ],
    triggers: ['fingerprints_append: fingerprints'],
  });
});

test('a virtual table is read with the columns its arguments name', () => {
  const schema = parseSchema(`
CREATE VIRTUAL TABLE entry_names USING fts5 (
  names,
  synonyms UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2'
);
`);

  expect(schema).toStrictEqual({
    tables: [
      {
        name: 'entry_names',
        kind: 'virtual',
        options: ['USING fts5'],
        columns: [untyped('names'), untyped('synonyms')],
        indexes: [],
      },
    ],
    triggers: [],
  });
});

test('a statement written without a space before its parenthesis is read', () => {
  const schema = parseSchema(`
CREATE TABLE notes(id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT);
CREATE INDEX notes_body ON notes(body);
CREATE VIRTUAL TABLE note_words USING fts5(body);
`);

  expect(schema).toStrictEqual({
    tables: [
      {
        name: 'notes',
        kind: 'table',
        options: [],
        columns: [
          column('id', 'INTEGER', { primaryKey: true }),
          column('body', 'TEXT'),
        ],
        indexes: ['notes_body (body)'],
      },
      {
        name: 'note_words',
        kind: 'virtual',
        options: ['USING fts5'],
        columns: [untyped('body')],
        indexes: [],
      },
    ],
    triggers: [],
  });
});

test('the tables SQLite keeps for itself are left out', () => {
  const schema = parseSchema(`
CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT);
CREATE TABLE sqlite_sequence(name,seq);
CREATE TABLE sqlite_stat1(tbl,idx,stat);
`);

  expect(schema.tables.map((table) => table.name)).toStrictEqual(['notes']);
});

test('a foreign key written on its column or as a constraint is read, a composite one on its first column', () => {
  const schema = parseSchema(`
CREATE TABLE parents (id INTEGER PRIMARY KEY);
CREATE TABLE children (
  parent_id INTEGER REFERENCES parents (id),
  left_id INTEGER,
  right_id INTEGER,
  FOREIGN KEY (left_id, right_id) REFERENCES "pairs" (a, b)
);
`);

  expect(schema.tables[1]?.columns).toStrictEqual([
    column('parent_id', 'INTEGER', { references: 'parents' }),
    column('left_id', 'INTEGER', { references: 'pairs' }),
    column('right_id', 'INTEGER'),
  ]);
});

test('a column that is unique, or a primary key of a quoted name, is flagged', () => {
  const schema = parseSchema(`
CREATE TABLE tokens ("id" INTEGER, secret TEXT UNIQUE NOT NULL, note TEXT NOT NULL UNIQUE, PRIMARY KEY ("id"));
`);

  expect(schema.tables[0]?.columns).toStrictEqual([
    column('id', 'INTEGER', { primaryKey: true }),
    column('secret', 'TEXT', { unique: true, notNull: true }),
    column('note', 'TEXT', { unique: true, notNull: true }),
  ]);
});

test('comments are dropped, and a trigger holding several statements is one trigger', () => {
  const schema = parseSchema(`
-- the books
CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT); -- and nothing else
CREATE TRIGGER IF NOT EXISTS books_after_update AFTER UPDATE OF title, id ON books
BEGIN
  UPDATE books SET title = lower(title) WHERE id = NEW.id;
  DELETE FROM books WHERE id < 0;
END;
CREATE TRIGGER "books_before_delete" BEFORE DELETE ON "books" BEGIN SELECT 1; END;
`);

  expect(schema.tables.map((table) => table.name)).toStrictEqual(['books']);
  expect(schema.triggers).toStrictEqual([
    'books_after_update: books',
    'books_before_delete: books',
  ]);
});

test('an index of a table the script does not declare is dropped', () => {
  const schema = parseSchema(`
CREATE TABLE books (id INTEGER PRIMARY KEY);
CREATE INDEX elsewhere_idx ON elsewhere (id);
`);

  expect(schema.tables[0]?.indexes).toStrictEqual([]);
});

test('an empty script declares nothing', () => {
  expect(parseSchema('')).toStrictEqual({ tables: [], triggers: [] });
});

test('the first of two tables of one name takes the index', () => {
  const schema = parseSchema(`
CREATE TABLE twin (a INTEGER);
CREATE TABLE twin (b INTEGER);
CREATE INDEX twin_idx ON twin (a);
`);

  expect(schema.tables.map((table) => table.indexes)).toStrictEqual([
    ['twin_idx (a)'],
    [],
  ]);
});

test('a trailing comma leaves no empty column', () => {
  const schema = parseSchema('CREATE TABLE trailing (a INTEGER, );');

  expect(schema.tables[0]?.columns).toStrictEqual([column('a', 'INTEGER')]);
});
