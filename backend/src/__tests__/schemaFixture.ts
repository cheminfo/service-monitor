import { FLAGS_LEGEND } from '../schema/drawSchema.ts';
import type {
  SchemaDrawingOptions,
  SchemaGroup,
} from '../schema/drawingTypes.ts';
import type { Place } from '../schema/layoutTypes.ts';
import { parseSchema } from '../schema/parseSchema.ts';

/** The tables a library of the catalog creates, as SQLite keeps them. */
export const CATALOG_SQL = `
CREATE TABLE authors (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, born INTEGER);
CREATE TABLE books (id INTEGER PRIMARY KEY, author_id INTEGER NOT NULL REFERENCES authors (id), title TEXT NOT NULL, isbn TEXT, listed INTEGER NOT NULL DEFAULT 1);
CREATE INDEX books_author ON books (author_id);
CREATE UNIQUE INDEX books_isbn ON books (isbn) WHERE isbn IS NOT NULL;
CREATE VIRTUAL TABLE book_titles USING fts5 (title, content = 'books', content_rowid = 'id');
CREATE TRIGGER books_titles_insert AFTER INSERT ON books BEGIN INSERT INTO book_titles (rowid, title) VALUES (NEW.id, NEW.title); END;
`;

/** The tables of the lending desk: one of them has no place. */
export const LENDING_SQL = `
CREATE TABLE readers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE);
CREATE TABLE loans (book_id INTEGER NOT NULL REFERENCES books (id), reader_id INTEGER NOT NULL, since INTEGER NOT NULL, due INTEGER NOT NULL, PRIMARY KEY (book_id, reader_id, since), FOREIGN KEY (reader_id) REFERENCES readers (id)) WITHOUT ROWID;
CREATE INDEX loans_by_reader_and_due_date ON loans (reader_id, due, since, book_id);
CREATE VIEW overdue AS SELECT book_id, reader_id, due FROM loans WHERE due < strftime('%s', 'now');
CREATE TABLE fines (reader_id INTEGER NOT NULL REFERENCES readers (id), amount REAL NOT NULL) STRICT;
CREATE TRIGGER loans_insert AFTER INSERT ON loans BEGIN SELECT 1; END;
CREATE TRIGGER loans_update AFTER UPDATE OF due ON loans BEGIN SELECT 1; END;
CREATE TRIGGER loans_delete AFTER DELETE ON loans BEGIN SELECT 1; END;
`;

/** Where the catalog's tables go. */
export const CATALOG_PLACES = new Map<string, Place>([
  ['authors', { x: 40, y: 0, tint: '#0f766e' }],
  ['books', { x: 40, y: 0, tint: '#0f766e' }],
  ['book_titles', { x: 400, y: 0, tint: '#5b6875' }],
]);

/** Where the lending desk's tables go. */
export const LENDING_PLACES = new Map<string, Place>([
  ['readers', { x: 40, y: 0, tint: '#be185d' }],
  ['loans', { x: 400, y: 0, tint: '#be185d' }],
  ['overdue', { x: 400, y: 0, tint: '#be185d' }],
]);

/**
 * One group of a drawing's options.
 * @param options - the options
 * @param index - the group's place among the frames
 * @returns the group
 */
export function groupOf(
  options: SchemaDrawingOptions,
  index: number,
): SchemaGroup {
  const group = options.groups[index];
  if (group === undefined) throw new Error(`no group ${index}`);
  return group;
}

/**
 * The options of a drawing of two groups: the catalog in a dotted frame, the
 * lending desk under it.
 * @param overrides - what differs from the usual options
 * @returns the options
 */
export function fixtureOptions(
  overrides: Partial<SchemaDrawingOptions> = {},
): SchemaDrawingOptions {
  return {
    title: [
      { text: 'lend', color: '#be185d' },
      { text: '.', color: '#8a96a3' },
      { text: 'desk', color: '#0f766e' },
    ],
    legend: `Drawn by npm run schema. ${FLAGS_LEGEND}.`,
    linkColor: '#be185d',
    groups: [
      {
        heading: 'db.sqlite — catalog 2.0',
        notes: [
          'Created and migrated by the catalog library.',
          'The desk never writes them.',
        ],
        schema: parseSchema(CATALOG_SQL),
        places: CATALOG_PLACES,
        triggersHeading: 'Triggers',
        external: true,
      },
      {
        heading: 'db.sqlite — lending desk',
        notes: ['Written by the migrations of the desk.'],
        schema: parseSchema(LENDING_SQL),
        places: LENDING_PLACES,
        triggersHeading: 'Triggers — what a loan changes',
      },
    ],
    ...overrides,
  };
}
