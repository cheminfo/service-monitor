import { DatabaseSync } from 'node:sqlite';

import { expect, onTestFinished, test } from 'vitest';

import { parseSchema } from '../schema/parseSchema.ts';
import {
  readSchemaSql,
  readSchemaStatements,
} from '../schema/readSchemaSql.ts';

/**
 * A database as a host's migrations leave it: a tool's own record of them, a
 * table that counts its rows by AUTOINCREMENT, a full-text index with the
 * tables SQLite keeps behind it, and what hangs on a table.
 * @returns the connection, closed when the calling test finishes
 */
function migratedDatabase(): DatabaseSync {
  const database = new DatabaseSync(':memory:');
  onTestFinished(() => {
    database.close();
  });
  database.exec(`
    CREATE TABLE schemaversion (version BIGINT PRIMARY KEY, name TEXT);
    CREATE INDEX schemaversion_name ON schemaversion (name);
    CREATE TABLE authors (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
    CREATE TABLE books (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES authors (id), title TEXT);
    CREATE INDEX books_author ON books (author_id);
    CREATE VIRTUAL TABLE book_titles USING fts5 (title);
    CREATE VIEW titled AS SELECT id, title FROM books;
    CREATE TRIGGER books_insert AFTER INSERT ON books BEGIN SELECT 1; END;
    INSERT INTO authors (name) VALUES ('Ada');
  `);
  return database;
}

test('the statements of a database are read in the order SQLite keeps them, without what is not the host’s', () => {
  expect(readSchemaStatements(migratedDatabase())).toStrictEqual([
    {
      name: 'authors',
      tableName: 'authors',
      sql: 'CREATE TABLE authors (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE)',
    },
    {
      name: 'books',
      tableName: 'books',
      sql: 'CREATE TABLE books (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES authors (id), title TEXT)',
    },
    {
      name: 'books_author',
      tableName: 'books',
      sql: 'CREATE INDEX books_author ON books (author_id)',
    },
    {
      name: 'book_titles',
      tableName: 'book_titles',
      sql: 'CREATE VIRTUAL TABLE book_titles USING fts5 (title)',
    },
    {
      name: 'titled',
      tableName: 'titled',
      sql: 'CREATE VIEW titled AS SELECT id, title FROM books',
    },
    {
      name: 'books_insert',
      tableName: 'books',
      sql: 'CREATE TRIGGER books_insert AFTER INSERT ON books BEGIN SELECT 1; END',
    },
  ]);
});

test('the tables the migrations tool keeps are left out, with their indexes, unless they are asked for', () => {
  const database = migratedDatabase();
  const defaults = readSchemaStatements(database);
  const all = readSchemaStatements(database, { ignoredTables: [] });

  expect(all.map((statement) => statement.name)).toStrictEqual([
    'schemaversion',
    'schemaversion_name',
    ...defaults.map((statement) => statement.name),
  ]);
});

test('a host names the tables to leave out, with what hangs on them', () => {
  const database = migratedDatabase();
  const statements = readSchemaStatements(database, {
    ignoredTables: ['schemaversion', 'books'],
  });

  expect(statements.map((statement) => statement.name)).toStrictEqual([
    'authors',
    'book_titles',
    'titled',
  ]);
});

test('the statements are joined into a script parseSchema reads', () => {
  const database = migratedDatabase();
  const sql = readSchemaSql(database);

  expect(sql).toBe(
    [
      'CREATE TABLE authors (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);',
      'CREATE TABLE books (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES authors (id), title TEXT);',
      'CREATE INDEX books_author ON books (author_id);',
      'CREATE VIRTUAL TABLE book_titles USING fts5 (title);',
      'CREATE VIEW titled AS SELECT id, title FROM books;',
      'CREATE TRIGGER books_insert AFTER INSERT ON books BEGIN SELECT 1; END;',
    ].join('\n'),
  );

  const schema = parseSchema(sql);

  expect(schema.tables.map((table) => table.name)).toStrictEqual([
    'authors',
    'books',
    'book_titles',
    'titled',
  ]);
  expect(schema.tables[1]?.indexes).toStrictEqual(['books_author (author_id)']);
  expect(schema.triggers).toStrictEqual(['books_insert: books']);
});

test('a database with nothing the host made reads as an empty script', () => {
  const database = new DatabaseSync(':memory:');
  onTestFinished(() => {
    database.close();
  });

  expect(readSchemaStatements(database)).toStrictEqual([]);
  expect(readSchemaSql(database)).toBe('');
});
