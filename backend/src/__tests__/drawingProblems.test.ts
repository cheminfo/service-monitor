import { expect, test } from 'vitest';

import type { LinkCurve } from '../schema/drawShapes.ts';
import { linkCurve } from '../schema/drawShapes.ts';
import { layOutDrawing } from '../schema/drawing.ts';
import type { Area } from '../schema/drawingAreas.ts';
import { intersects, runsThrough } from '../schema/drawingAreas.ts';
import { drawingProblems } from '../schema/drawingProblems.ts';
import type { DrawingLayout, GroupLayout } from '../schema/drawingTypes.ts';
import type { Box, Place } from '../schema/layoutTypes.ts';
import { parseSchema } from '../schema/parseSchema.ts';
import type { SchemaColumn } from '../schema/schemaTypes.ts';

import { fixtureOptions } from './schemaFixture.ts';

const PAIR = `
CREATE TABLE alpha (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE beta (id INTEGER PRIMARY KEY, name TEXT);
`;
const THREE = `
CREATE TABLE alpha (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE gamma (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE beta (id INTEGER PRIMARY KEY, alpha_id INTEGER REFERENCES alpha (id));
`;

/**
 * Lay out one group of the tables of a script.
 * @param sql - the script
 * @param places - the tables' left edge and the distance under the notes
 * @returns the drawing, laid out
 */
function layoutOf(
  sql: string,
  places: Array<[string, { x: number; y: number }]>,
): DrawingLayout {
  const placed = new Map<string, Place>();
  for (const [name, place] of places) {
    placed.set(name, { ...place, tint: '#000000' });
  }
  return layOutDrawing({
    title: [{ text: 'site', color: '#000000' }],
    legend: 'legend',
    linkColor: '#000000',
    minWidth: 400,
    groups: [
      {
        heading: 'heading',
        notes: ['A note.'],
        schema: parseSchema(sql),
        places: placed,
        triggersHeading: 'Triggers',
      },
    ],
  });
}

/**
 * Two tables side by side.
 * @param betaX - the left edge of the second
 * @returns the drawing, laid out
 */
function pairAt(betaX: number): DrawingLayout {
  return layoutOf(PAIR, [
    ['alpha', { x: 40, y: 0 }],
    ['beta', { x: betaX, y: 0 }],
  ]);
}

/**
 * The first frame of a drawing.
 * @param layout - the drawing, laid out
 * @returns the frame
 */
function frameOf(layout: DrawingLayout): GroupLayout {
  const [frame] = layout.groups;
  if (frame === undefined) throw new Error('the drawing has no frame');
  return frame;
}

/**
 * A box of a frame.
 * @param frame - the frame
 * @param name - the table's name
 * @returns the box
 */
function boxOf(frame: GroupLayout, name: string): Box {
  const box = frame.boxes.get(name);
  if (box === undefined) throw new Error(`the frame has no box ${name}`);
  return box;
}

/**
 * A column of a box.
 * @param box - the box
 * @param name - the column's name
 * @returns the column
 */
function columnOf(box: Box, name: string): SchemaColumn {
  for (const column of box.table.columns) {
    if (column.name === name) return column;
  }
  throw new Error(`the box has no column ${name}`);
}

test('a layout of two groups, links across them and a table without a place has no problem', () => {
  expect(drawingProblems(layOutDrawing(fixtureOptions()))).toStrictEqual([]);
});

test('two boxes closer than 20px are reported, 20px apart is enough', () => {
  // alpha ends at 177: beta at 197 keeps the 20px.
  expect(drawingProblems(pairAt(190))).toStrictEqual([
    'alpha and beta are closer than 20px',
  ]);
  expect(drawingProblems(pairAt(196))).toStrictEqual([
    'alpha and beta are closer than 20px',
  ]);
  expect(drawingProblems(pairAt(197))).toStrictEqual([]);
});

test('a box out of the left edge, out of the top of its frame, or out of its right or bottom is reported', () => {
  expect(
    drawingProblems(
      layoutOf(PAIR, [
        ['alpha', { x: 0, y: 0 }],
        ['beta', { x: 400, y: 0 }],
      ]),
    ),
  ).toStrictEqual(['alpha is out of its frame']);

  const narrow = pairAt(400);
  narrow.width = 150;

  expect(drawingProblems(narrow)).toStrictEqual([
    'alpha is out of its frame',
    'beta is out of its frame',
  ]);

  const short = pairAt(400);
  frameOf(short).bottom = 200;

  expect(drawingProblems(short)).toStrictEqual([
    'alpha is out of its frame',
    'beta is out of its frame',
  ]);
});

test('a box that rises into the notes is out of its frame, and the notes run into it', () => {
  const layout = layoutOf(PAIR, [
    ['alpha', { x: 40, y: -40 }],
    ['beta', { x: 400, y: 0 }],
  ]);

  expect(drawingProblems(layout)).toStrictEqual([
    'alpha is out of its frame',
    '"A note." runs into alpha',
  ]);
});

test('a foreign key that runs through a box it does not join is reported, and one that goes around is not', () => {
  const through = layoutOf(THREE, [
    ['alpha', { x: 40, y: 0 }],
    ['gamma', { x: 400, y: 0 }],
    ['beta', { x: 760, y: 0 }],
  ]);
  const around = layoutOf(THREE, [
    ['alpha', { x: 40, y: 0 }],
    ['gamma', { x: 400, y: 300 }],
    ['beta', { x: 760, y: 0 }],
  ]);

  expect(drawingProblems(through)).toStrictEqual([
    'beta.alpha_id → alpha runs through gamma',
  ]);
  expect(drawingProblems(around)).toStrictEqual([]);
});

test('a line of text on a foreign key is reported', () => {
  const layout = layoutOf(THREE, [
    ['alpha', { x: 40, y: 0 }],
    ['beta', { x: 760, y: 0 }],
  ]);
  const frame = frameOf(layout);
  const beta = boxOf(frame, 'beta');
  const alpha = boxOf(frame, 'alpha');
  // The middle of the curve, at t = 0.5: (P0 + 3 P1 + 3 P2 + P3) / 8.
  const [start, first, second, end] = linkCurve(
    beta,
    columnOf(beta, 'alpha_id'),
    alpha,
  ).curve;
  const middle = {
    x: (start.x + 3 * first.x + 3 * second.x + end.x) / 8,
    y: (start.y + 3 * first.y + 3 * second.y + end.y) / 8,
  };
  frame.triggers = {
    heading: 'Triggers',
    lines: ['t: x'],
    x: middle.x - 20,
    y: middle.y - 12,
  };

  expect(drawingProblems(layout)).toStrictEqual([
    '"Triggers" runs into beta.alpha_id → alpha',
  ]);
});

/**
 * A rectangle.
 * @param left - its left edge
 * @param top - its top
 * @param right - its right edge
 * @param bottom - its bottom
 * @returns the area
 */
function area(left: number, top: number, right: number, bottom: number): Area {
  return { name: 'area', left, top, right, bottom };
}

test('two areas intersect when they come closer than the margin', () => {
  const first = area(0, 0, 100, 50);

  expect(intersects(first, area(110, 0, 200, 50), 20)).toBe(true);
  expect(intersects(first, area(110, 0, 200, 50), 10)).toBe(false);
  expect(intersects(first, area(0, 60, 100, 90), 11)).toBe(true);
  expect(intersects(first, area(0, 60, 100, 90), 10)).toBe(false);
  expect(intersects(area(110, 0, 200, 50), first, 20)).toBe(true);
});

test('a link runs through an area when a point along it lies within, its two ends left out', () => {
  // A straight line from 0 to 640, 10px for every 1/64th of its length.
  const line: LinkCurve['curve'] = [
    { x: 0, y: 100 },
    { x: 640 / 3, y: 100 },
    { x: (2 * 640) / 3, y: 100 },
    { x: 640, y: 100 },
  ];

  expect(runsThrough(line, area(300, 90, 340, 110), 0)).toBe(true);
  expect(runsThrough(line, area(300, 90, 340, 110), -20)).toBe(false);
  expect(runsThrough(line, area(300, 120, 340, 140), 0)).toBe(false);
  expect(runsThrough(line, area(300, 120, 340, 140), 25)).toBe(true);
  // The first and the last two steps, 0 to 10 and 630 to 640, are the ends.
  expect(runsThrough(line, area(-10, 90, 15, 110), 0)).toBe(false);
  expect(runsThrough(line, area(625, 90, 700, 110), 0)).toBe(false);
  expect(runsThrough(line, area(21, 90, 29, 110), 0)).toBe(false);
  expect(runsThrough(line, area(15, 90, 25, 110), 0)).toBe(true);
});
