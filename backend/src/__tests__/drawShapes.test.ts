import { expect, test } from 'vitest';

import {
  drawBox,
  drawLink,
  drawViewLink,
  linkCurve,
} from '../schema/drawShapes.ts';
import { layOutBox } from '../schema/layout.ts';
import type { Box } from '../schema/layoutTypes.ts';
import { parseSchema } from '../schema/parseSchema.ts';
import type { SchemaColumn } from '../schema/schemaTypes.ts';

/**
 * A box of the script's first table.
 * @param sql - the script
 * @param x - the box's left edge
 * @param y - the box's top
 * @returns the box
 */
function boxAt(sql: string, x: number, y: number): Box {
  const table = parseSchema(sql).tables[0];
  if (table === undefined) throw new Error('no table in the script');
  return layOutBox(table, x, y, '#112233');
}

const CHILD = `CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent (id));`;
const PARENT = 'CREATE TABLE parent (id INTEGER PRIMARY KEY);';

/**
 * A column of a table, found by its name.
 * @param box - the box of the table
 * @param name - the column's name
 * @returns the column
 */
function columnOf(box: Box, name: string): SchemaColumn {
  const column = box.table.columns.find((candidate) => candidate.name === name);
  if (column === undefined) throw new Error(`no column ${name}`);
  return column;
}

test('a link leaves a box on the right and reaches the one it points at on its left', () => {
  const child = boxAt(CHILD, 40, 0);
  const parent = boxAt(PARENT, 400, 100);

  // child is 238px wide: its right edge is 278; its parent_id row is 62.5px
  // under its top, and the id row of parent 43.5px under its own.
  expect(linkCurve(child, columnOf(child, 'parent_id'), parent)).toStrictEqual({
    curve: [
      { x: 278, y: 62.5 },
      { x: 318, y: 62.5 },
      { x: 360, y: 143.5 },
      { x: 400, y: 143.5 },
    ],
    pointing: 'right',
  });
});

test('a link to a box on its left leaves by the left edge and reaches the right edge', () => {
  const child = boxAt(CHILD, 400, 0);
  const parent = boxAt(PARENT, 40, 100);

  expect(linkCurve(child, columnOf(child, 'parent_id'), parent)).toStrictEqual({
    curve: [
      { x: 400, y: 62.5 },
      { x: 360, y: 62.5 },
      { x: 217, y: 143.5 },
      { x: 177, y: 143.5 },
    ],
    pointing: 'left',
  });
});

test('two boxes of one column are joined along their left edges, bulging out', () => {
  const child = boxAt(CHILD, 60, 0);
  const parent = boxAt(PARENT, 40, 100);

  expect(linkCurve(child, columnOf(child, 'parent_id'), parent)).toStrictEqual({
    curve: [
      { x: 40, y: 62.5 },
      { x: -20, y: 62.5 },
      { x: -20, y: 143.5 },
      { x: 40, y: 143.5 },
    ],
    pointing: 'right',
  });
});

test('a link reaches the first column of the primary key, and the top of a box that has none', () => {
  const child = boxAt(CHILD, 400, 0);
  const keyless = boxAt(
    'CREATE TABLE parent (name TEXT, id INTEGER);',
    40,
    100,
  );
  const composite = boxAt(
    'CREATE TABLE parent (a INTEGER, b INTEGER, PRIMARY KEY (b, a));',
    40,
    100,
  );

  const column = columnOf(child, 'parent_id');

  // Without a primary key the answer is the id column, found at its row.
  expect(linkCurve(child, column, keyless).curve[3]).toStrictEqual({
    x: 40 + keyless.width,
    y: 100 + 30 + 1.5 * 19 + 4,
  });
  // The key's columns are read in the order the table declares its columns.
  expect(linkCurve(child, column, composite).curve[3]).toStrictEqual({
    x: 40 + composite.width,
    y: 100 + 30 + 0.5 * 19 + 4,
  });

  // A table with neither a key nor an id column is reached at its top.
  const bare = boxAt('CREATE TABLE parent (name TEXT);', 40, 100);

  expect(linkCurve(child, column, bare).curve[3]).toStrictEqual({
    x: 40 + bare.width,
    y: 100,
  });
});

test('a link starts at the top of its box when the column is not one of its rows', () => {
  const child = boxAt(CHILD, 40, 10);
  const parent = boxAt(PARENT, 400, 100);
  const ghost: SchemaColumn = {
    name: 'ghost',
    type: '',
    primaryKey: false,
    notNull: false,
    unique: false,
  };

  expect(linkCurve(child, ghost, parent).curve[0]).toStrictEqual({
    x: 278,
    y: 10,
  });
});

test('a link is a curve, a dot where it leaves and an arrow where it arrives', () => {
  const child = boxAt(CHILD, 40, 0);
  const parent = boxAt(PARENT, 400, 100);
  const column = columnOf(child, 'parent_id');

  expect(drawLink(child, column, parent, '#123456')).toBe(
    [
      '<path d="M278 62.5C318 62.5 360 143.5 400 143.5" fill="none" stroke="#123456" stroke-width="1.6"/>',
      '<circle cx="278" cy="62.5" r="3.5" fill="#123456"/>',
      '<path d="M400 143.5l-9 -5v10Z" fill="#123456"/>',
    ].join('\n'),
  );
  expect(
    drawLink(boxAt(CHILD, 400, 0), column, boxAt(PARENT, 40, 100), '#123456'),
  ).toBe(
    [
      '<path d="M400 62.5C360 62.5 217 143.5 177 143.5" fill="none" stroke="#123456" stroke-width="1.6"/>',
      '<circle cx="400" cy="62.5" r="3.5" fill="#123456"/>',
      '<path d="M177 143.5l9 -5v10Z" fill="#123456"/>',
    ].join('\n'),
  );
});

test('what a view reads is joined to it by a dashed line, 40px in from the left edge of the view', () => {
  const view = boxAt('CREATE VIEW seen AS SELECT id FROM parent;', 400, 300);
  const parent = boxAt(PARENT, 400, 100);

  // parent is 61px tall (a header, one row and 12px): its bottom is 161.
  expect(drawViewLink(view, parent)).toBe(
    '<path d="M440 161V300" stroke="#8a96a3" stroke-width="1.6" stroke-dasharray="5 4"/>',
  );
});

test('a box is a header in its tint, a row per column, and its index lines under a rule', () => {
  const box = boxAt(
    `
CREATE TABLE books (id INTEGER PRIMARY KEY, isbn TEXT NOT NULL) STRICT;
CREATE INDEX books_isbn ON books (isbn);
`,
    40,
    100,
  );

  expect(drawBox(box, '#123456')).toBe(
    [
      '<g>',
      '<rect x="40" y="100" width="180" height="105" rx="10" fill="#ffffff" stroke="#c3cad3"/>',
      '<path d="M40 130V110a10 10 0 0 1 10 -10H210a10 10 0 0 1 10 10V130Z" fill="#112233"/>',
      '<text x="52" y="120" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#ffffff">books<tspan font-weight="400" fill-opacity="0.85">  STRICT</tspan></text>',
      '<text x="52" y="149" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#16202c">id<tspan fill="#8a96a3">  INTEGER</tspan><tspan fill="#5b6875">  PK</tspan></text>',
      '<text x="52" y="168" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#16202c">isbn<tspan fill="#8a96a3">  TEXT</tspan><tspan fill="#5b6875">  NN</tspan></text>',
      '<line x1="40" x2="220" y1="178" y2="178" stroke="#dfe3e8"/>',
      '<text x="52" y="192" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#5b6875" xml:space="preserve">idx books_isbn (isbn)</text>',
      '</g>',
    ].join('\n'),
  );
});

test('a view is drawn dashed and says so, and the flags that point along a link take its colour', () => {
  const view = boxAt('CREATE VIEW seen AS SELECT id FROM parent;', 40, 0);
  const child = boxAt(CHILD, 40, 0);

  expect(drawBox(view, '#123456')).toContain(
    'stroke="#c3cad3" stroke-dasharray="5 4"/>',
  );
  expect(drawBox(view, '#123456')).toContain('>seen  (view)<tspan');
  expect(drawBox(child, '#123456')).toContain(
    '<tspan fill="#123456">  FK→parent</tspan>',
  );
  expect(drawBox(child, '#123456')).not.toContain('stroke-dasharray');
});
