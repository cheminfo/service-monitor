import { expect, test } from 'vitest';

import { drawSchema } from '../schema/drawSchema.ts';
import type { SchemaDrawingOptions } from '../schema/drawingTypes.ts';
import type {
  Schema,
  SchemaColumn,
  SchemaTable,
} from '../schema/schemaTypes.ts';

const PLAIN_COLUMN: SchemaColumn = {
  name: 'c"d',
  type: 'T>',
  primaryKey: false,
  notNull: false,
  unique: false,
};

const COLUMN: SchemaColumn = { ...PLAIN_COLUMN, references: 'x&y' };

const TABLE: SchemaTable = {
  name: 'x&y',
  kind: 'table',
  options: ['X<Y'],
  indexes: ['i<j (k&l)'],
  columns: [COLUMN],
};

const SCHEMA: Schema = { tables: [TABLE], triggers: ['t&1: x&y'] };

/**
 * Options for a drawing of hand-built tables, with a character that is
 * special to XML in every text the drawing writes.
 * @param schema - the tables and triggers to draw
 * @returns the options
 */
function specialOptions(schema: Schema = SCHEMA): SchemaDrawingOptions {
  return {
    title: [{ text: 'a&b', color: '#112233' }],
    legend: 'it is a "legend" <of> a & b',
    linkColor: '#445566',
    groups: [
      {
        heading: 'h<h>',
        notes: ['n&n "quoted"'],
        triggersHeading: 'T&T',
        places: new Map([['x&y', { x: 40, y: 0, tint: '#778899' }]]),
        schema,
      },
    ],
  };
}

test('every text of the drawing is escaped for XML', () => {
  const svg = drawSchema(specialOptions());

  expect(svg).toContain('<tspan fill="#112233">a&amp;b</tspan>');
  expect(svg).toContain(
    '>it is a &quot;legend&quot; &lt;of&gt; a &amp; b</text>',
  );
  expect(svg).toContain('>h&lt;h&gt;</text>');
  expect(svg).toContain('>n&amp;n &quot;quoted&quot;</text>');
  expect(svg).toContain(
    '>x&amp;y<tspan font-weight="400" fill-opacity="0.85">  X&lt;Y</tspan>',
  );
  expect(svg).toContain(
    '>c&quot;d<tspan fill="#8a96a3">  T&gt;</tspan><tspan fill="#445566">  FK→x&amp;y</tspan>',
  );
  expect(svg).toContain('>idx i&lt;j (k&amp;l)</text>');
  expect(svg).toContain('>T&amp;T</text>');
  expect(svg).toContain('>t&amp;1: x&amp;y</text>');

  const text = svg.replaceAll(/<[^<>]*>/g, '');

  expect(text).not.toMatch(/[<>"]/);
  expect(text).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
});

test('a column that points into another database file says so in the link colour and draws no line', () => {
  const column: SchemaColumn = {
    ...PLAIN_COLUMN,
    refersTo: { database: 'search', table: 'terms', column: 'id' },
  };
  const svg = drawSchema(
    specialOptions({
      tables: [{ ...TABLE, columns: [column] }],
      triggers: [],
    }),
  );

  expect(svg).toContain('<tspan fill="#445566">  →search.terms</tspan>');
  expect(svg).not.toContain('<circle');
});

test('a foreign key to a table that is not drawn, and a view of one, have no line', () => {
  const view: SchemaTable = {
    name: 'seen',
    kind: 'view',
    options: [],
    indexes: [],
    columns: [],
    from: 'missing',
  };
  const svg = drawSchema(
    specialOptions({
      tables: [
        { ...TABLE, columns: [{ ...COLUMN, references: 'missing' }] },
        view,
      ],
      triggers: [],
    }),
  );

  expect(svg).toContain('FK→missing');
  expect(svg).not.toContain('<circle');
  expect(svg).not.toContain('stroke="#8a96a3" stroke-width="1.6"');
});
