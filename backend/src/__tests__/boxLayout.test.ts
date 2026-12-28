import { expect, test } from 'vitest';

import { layOutBox, layOutGroup } from '../schema/layout.ts';
import { parseSchema } from '../schema/parseSchema.ts';
import type { SchemaTable } from '../schema/schemaTypes.ts';

/**
 * The first table of a script.
 * @param sql - the script
 * @returns the table
 */
function tableOf(sql: string): SchemaTable {
  const table = parseSchema(sql).tables[0];
  if (table === undefined) throw new Error('no table in the script');
  return table;
}

test('a box is as wide as its longest line and as tall as its rows and indexes', () => {
  const box = layOutBox(
    tableOf(
      'CREATE TABLE authors (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, born INTEGER);',
    ),
    40,
    196,
    '#0f766e',
  );

  // "name  TEXT  UQ NN" is the longest line: 17 characters of 7.22px, and 28px.
  expect(box.width).toBe(151);
  // A header of 30px, three rows of 19px, and 12px under them.
  expect(box.height).toBe(99);
  expect(
    box.rows.map(({ name, type, flags }) => [name, type, flags]),
  ).toStrictEqual([
    ['id', 'INTEGER', 'PK'],
    ['name', 'TEXT', 'UQ NN'],
    ['born', 'INTEGER', ''],
  ]);
  expect([...box.rowY]).toStrictEqual([
    ['id', 239.5],
    ['name', 258.5],
    ['born', 277.5],
  ]);
  expect(box.tint).toBe('#0f766e');
});

test('an index adds its line, a rule and 6px to a box', () => {
  const plain = layOutBox(
    tableOf('CREATE TABLE books (id INTEGER PRIMARY KEY, isbn TEXT);'),
    40,
    0,
    '#000000',
  );
  const indexed = layOutBox(
    tableOf(`
CREATE TABLE books (id INTEGER PRIMARY KEY, isbn TEXT);
CREATE UNIQUE INDEX books_isbn ON books (isbn) WHERE isbn IS NOT NULL;
`),
    40,
    0,
    '#000000',
  );

  expect(plain.indexLines).toStrictEqual([]);
  expect(plain.height).toBe(30 + 2 * 19 + 12);
  expect(indexed.indexLines).toStrictEqual([
    'idx unique books_isbn (isbn) partial',
  ]);
  expect(indexed.height).toBe(30 + 3 * 19 + 12 + 6);
  // The index line, 36 characters, is the longest line of the box.
  expect(indexed.width).toBe(Math.ceil(36 * 7.22) + 28);
});

test('an index too long for a line wraps its columns under its name', () => {
  const table = tableOf(`
CREATE TABLE wide (alpha_column, beta_column, gamma_column, delta_column, epsilon_column);
CREATE INDEX wide_all ON wide (alpha_column, beta_column, gamma_column, delta_column, epsilon_column);
`);

  expect(layOutBox(table, 40, 0, '#000000').indexLines).toStrictEqual([
    'idx wide_all',
    '    (alpha_column, beta_column,',
    '     gamma_column, delta_column,',
    '     epsilon_column)',
  ]);
});

test('a row says its key, its foreign key, its unique and not null flags, in that order', () => {
  const table: SchemaTable = {
    name: 'links',
    kind: 'table',
    options: ['STRICT'],
    indexes: [],
    columns: [
      {
        name: 'a',
        type: 'INTEGER',
        primaryKey: true,
        notNull: true,
        unique: false,
      },
      {
        name: 'b',
        type: 'INTEGER',
        primaryKey: true,
        notNull: false,
        unique: true,
        references: 'others',
      },
      {
        name: 'c',
        type: 'TEXT',
        primaryKey: false,
        notNull: true,
        unique: true,
        references: 'others',
        refersTo: { database: 'search', table: 'terms', column: 'id' },
      },
      {
        name: 'd',
        type: 'TEXT',
        primaryKey: false,
        notNull: false,
        unique: false,
      },
    ],
  };

  expect(
    layOutBox(table, 0, 0, '#000000').rows.map(({ flags, linked }) => [
      flags,
      linked,
    ]),
  ).toStrictEqual([
    ['PK', false],
    ['PK FK→others UQ', true],
    ['FK→others →search.terms UQ NN', true],
    ['', false],
  ]);
});

test('a box that grows pushes the next of its column down, and a place asking lower is kept', () => {
  const schema = parseSchema(`
CREATE TABLE first (id INTEGER PRIMARY KEY, a TEXT, b TEXT, c TEXT);
CREATE TABLE second (id INTEGER PRIMARY KEY);
CREATE TABLE third (id INTEGER PRIMARY KEY);
`);
  const boxes = layOutGroup(
    schema,
    new Map([
      ['first', { x: 40, y: 0, tint: '#111111' }],
      ['second', { x: 40, y: 0, tint: '#222222' }],
      ['third', { x: 40, y: 500, tint: '#333333' }],
    ]),
    { top: 100, right: 1000, tint: '#999999' },
  );

  const first = boxes.get('first');
  const second = boxes.get('second');
  const third = boxes.get('third');

  expect([first?.y, first?.height]).toStrictEqual([100, 30 + 4 * 19 + 12]);
  expect(second?.y).toBe(100 + 30 + 4 * 19 + 12 + 30);
  expect(third?.y).toBe(600);
  expect([first?.tint, second?.tint, third?.tint]).toStrictEqual([
    '#111111',
    '#222222',
    '#333333',
  ]);
});

test('tables without a place are laid out in rows under the others, wrapping at the right edge', () => {
  const schema = parseSchema(`
CREATE TABLE placed (id INTEGER PRIMARY KEY);
CREATE TABLE alpha (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE beta (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE gamma (id INTEGER PRIMARY KEY, name TEXT);
`);
  const boxes = layOutGroup(
    schema,
    new Map([['placed', { x: 40, y: 0, tint: '#111111' }]]),
    { top: 100, right: 360, tint: '#999999' },
  );

  // placed ends at 100 + 30 + 19 + 12 = 161; the rows start 30px under it.
  const at = (name: string) => [boxes.get(name)?.x, boxes.get(name)?.y];

  expect(at('alpha')).toStrictEqual([40, 191]);
  expect(at('beta')).toStrictEqual([207, 191]);
  // 191 + 30 + 2 * 19 + 12 = 271, and 30px under it.
  expect(at('gamma')).toStrictEqual([40, 301]);
  expect(boxes.get('gamma')?.tint).toBe('#999999');
  expect([...boxes.keys()]).toStrictEqual(['placed', 'alpha', 'beta', 'gamma']);
});

test('a place for a table the schema does not hold is ignored', () => {
  const boxes = layOutGroup(
    parseSchema('CREATE TABLE only_one (id INTEGER PRIMARY KEY);'),
    new Map([
      ['gone', { x: 40, y: 0, tint: '#111111' }],
      ['only_one', { x: 40, y: 0, tint: '#222222' }],
    ]),
    { top: 100, right: 1000, tint: '#999999' },
  );

  expect([...boxes.keys()]).toStrictEqual(['only_one']);
});

test('two tables of one name are drawn once, the first', () => {
  const boxes = layOutGroup(
    parseSchema(`
CREATE TABLE twin (id INTEGER PRIMARY KEY);
CREATE TABLE twin (other TEXT, more TEXT);
`),
    new Map([['twin', { x: 40, y: 0, tint: '#111111' }]]),
    { top: 100, right: 1000, tint: '#999999' },
  );

  expect([...boxes.keys()]).toStrictEqual(['twin']);
  expect(boxes.get('twin')?.rows.map((row) => row.name)).toStrictEqual(['id']);
});

test('tables are laid out in rows from the top when none has a place', () => {
  const boxes = layOutGroup(
    parseSchema('CREATE TABLE alpha (id INTEGER PRIMARY KEY);'),
    new Map(),
    { top: 100, right: 1000, tint: '#999999' },
  );

  expect([boxes.get('alpha')?.x, boxes.get('alpha')?.y]).toStrictEqual([
    40, 100,
  ]);
});
