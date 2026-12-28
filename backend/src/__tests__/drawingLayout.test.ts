import { expect, test } from 'vitest';

import { layOutDrawing } from '../schema/drawing.ts';
import type { SchemaDrawingOptions } from '../schema/drawingTypes.ts';
import type { Place } from '../schema/layoutTypes.ts';
import { parseSchema } from '../schema/parseSchema.ts';

import { fixtureOptions, groupOf } from './schemaFixture.ts';

/**
 * Options for a drawing of one group of tables.
 * @param sql - the tables and triggers
 * @param places - where the tables go
 * @param notes - the lines under the heading
 * @returns the options
 */
function oneGroup(
  sql: string,
  places: ReadonlyMap<string, Place>,
  notes: string[],
): SchemaDrawingOptions {
  return {
    title: [{ text: 'site', color: '#000000' }],
    legend: 'legend',
    linkColor: '#000000',
    minWidth: 400,
    groups: [
      {
        heading: 'heading',
        notes,
        schema: parseSchema(sql),
        places,
        triggersHeading: 'Triggers',
      },
    ],
  };
}

test('the frames stand one under the other, each holding its boxes under its notes', () => {
  const layout = layOutDrawing(fixtureOptions());

  const [catalog, lending] = layout.groups;

  expect([catalog?.top, catalog?.bottom]).toStrictEqual([92, 534]);
  expect([lending?.top, lending?.bottom]).toStrictEqual([570, 1097]);
  expect(layout.height).toBe(1097 + 24);
  // The notes end 30px above the boxes: two notes, then one.
  expect(catalog?.boxes.get('authors')?.y).toBe(92 + 54 + 20 + 30);
  expect(lending?.boxes.get('readers')?.y).toBe(570 + 54 + 30);
  expect([catalog?.external, lending?.external]).toStrictEqual([true, false]);
  expect(layout.legend).toBe(
    'Drawn by npm run schema. PK primary key · FK foreign key · UQ unique · NN not null.',
  );
});

test('the triggers go beside the notes when the list is no longer than they are and clears them, else under the last column', () => {
  const layout = layOutDrawing(fixtureOptions());

  const [catalog, lending] = layout.groups;

  expect(catalog?.triggers).toStrictEqual({
    heading: 'Triggers',
    lines: ['books_titles_insert: books'],
    x: 400,
    y: 92 + 54 - 40,
  });
  // The boxes of that column end at 945: the list starts 36px under them.
  expect(lending?.triggers).toStrictEqual({
    heading: 'Triggers — what a loan changes',
    lines: [
      'loans_insert: loans',
      'loans_update: loans',
      'loans_delete: loans',
    ],
    x: 400,
    y: 945 + 36,
  });
});

test('a list beside the notes would overlap them goes under the boxes instead', () => {
  const layout = layOutDrawing(
    oneGroup(
      `
CREATE TABLE books (id INTEGER PRIMARY KEY);
CREATE TRIGGER books_insert AFTER INSERT ON books BEGIN SELECT 1; END;
`,
      new Map([['books', { x: 40, y: 0, tint: '#000000' }]]),
      ['A note that runs past the column the list would stand in.'],
    ),
  );

  const [group] = layout.groups;

  // boxes: 92 + 54 + 30 = 176, a box of 30 + 19 + 12 = 61, then 36px.
  expect(group?.triggers.y).toBe(176 + 61 + 36);
  expect(group?.triggers.x).toBe(40);
  // The list is the last thing in the frame: 40 + 8 under its top, and 28.
  expect(group?.bottom).toBe(176 + 61 + 36 + 40 + 8 + 28);
});

test('a group with no trigger has no list, and the frame ends under its boxes', () => {
  const layout = layOutDrawing(
    oneGroup(
      'CREATE TABLE books (id INTEGER PRIMARY KEY);',
      new Map([['books', { x: 40, y: 0, tint: '#000000' }]]),
      ['A note.'],
    ),
  );

  const [group] = layout.groups;

  expect(group?.triggers.lines).toStrictEqual([]);
  expect(group?.bottom).toBe(176 + 61 + 28);
});

test('the drawing is as wide as what it holds, rounded up to ten, and never narrower than asked', () => {
  const options = fixtureOptions({ minWidth: 500 });

  // The widest thing is the box of loans: 400 + 288, and 40px to the edge.
  expect(layOutDrawing(options).width).toBe(730);
  expect(layOutDrawing(fixtureOptions({ minWidth: 900 })).width).toBe(900);
  expect(layOutDrawing(fixtureOptions()).width).toBe(1600);
  // A legend of 150 characters runs to 40 + 150 * 7.22 = 1123.
  expect(
    layOutDrawing(fixtureOptions({ minWidth: 500, legend: 'x'.repeat(150) }))
      .width,
  ).toBe(1170);
});

test('a long note or a long trigger widens the drawing too', () => {
  const first = groupOf(fixtureOptions(), 0);

  // A note runs from 40: 40 + 200 * 7.22 = 1484, and 40px to the edge.
  expect(
    layOutDrawing(
      fixtureOptions({
        minWidth: 500,
        groups: [{ ...first, notes: ['n'.repeat(200)] }],
      }),
    ).width,
  ).toBe(1530);
  // The list runs from its column: 400 + 100 * 7.22 = 1122.
  expect(
    layOutDrawing(
      fixtureOptions({
        minWidth: 500,
        groups: [
          {
            ...first,
            schema: { ...first.schema, triggers: ['t'.repeat(100)] },
          },
        ],
      }),
    ).width,
  ).toBe(1170);
});

test('a drawing of no group is the title and the legend', () => {
  const layout = layOutDrawing(fixtureOptions({ groups: [] }));

  expect(layout.groups).toStrictEqual([]);
  expect(layout.height).toBe(92 + 24);
});
