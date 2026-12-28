import type { LinkCurve } from './drawShapes.ts';
import { HEADING_BASELINE, LINE, NOTES_BASELINE } from './drawing.ts';
import type { DrawingLayout } from './drawingTypes.ts';
import { CHAR, LEFT } from './layout.ts';
import type { Box } from './layoutTypes.ts';

/** The first and last steps along a link that are not checked: its ends. */
const LINK_END_STEPS = 2;
/** How many steps a link is cut into to follow it. */
const LINK_STEPS = 64;
/** The width of one character of a heading, whose font is not monospace. */
const HEADING_ADVANCE = 10;

/** A rectangle of the drawing, named after what it holds. */
export interface Area {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where a box stands.
 * @param box - the box
 * @returns its area
 */
export function areaOf(box: Box): Area {
  const { table, x, y, width, height } = box;
  return {
    name: table.name,
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
  };
}

/**
 * Where each line of text outside the boxes stands, the width of the headings'
 * proportional font overestimated: the legend, each frame's heading and notes,
 * and each list of triggers that is drawn.
 * @param layout - the drawing, laid out
 * @returns their areas
 */
export function textAreas(layout: DrawingLayout): Area[] {
  const areas = [line(layout.legend, LEFT, 68, CHAR)];
  for (const group of layout.groups) {
    const { top, heading, notes, triggers } = group;
    areas.push(line(heading, LEFT, top + HEADING_BASELINE, HEADING_ADVANCE));
    for (const [i, note] of notes.entries()) {
      areas.push(line(note, LEFT, top + NOTES_BASELINE + i * LINE, CHAR));
    }
    const { heading: triggersHeading, lines, x, y } = triggers;
    if (lines.length === 0) continue;
    areas.push(line(triggersHeading, x, y + 16, CHAR));
    for (const [i, trigger] of lines.entries()) {
      areas.push(line(trigger, x, y + 40 + i * LINE, CHAR));
    }
  }
  return areas;
}

/**
 * Whether two areas come closer than a margin.
 * @param first - one area
 * @param second - the other
 * @param margin - the space they must keep
 * @returns whether they do not keep it
 */
export function intersects(first: Area, second: Area, margin: number): boolean {
  return (
    first.left < second.right + margin &&
    second.left < first.right + margin &&
    first.top < second.bottom + margin &&
    second.top < first.bottom + margin
  );
}

/**
 * Whether a link runs through an area, its two ends left out: they are where
 * it leaves one box and reaches another.
 * @param curve - the link's cubic Bézier
 * @param area - the area
 * @param margin - how far around the area counts, negative to shrink it
 * @returns whether a point along the link lies within the area
 */
export function runsThrough(
  curve: LinkCurve['curve'],
  area: Area,
  margin: number,
): boolean {
  const [start, first, second, end] = curve;
  for (let step = LINK_END_STEPS; step <= LINK_STEPS - LINK_END_STEPS; step++) {
    const along = step / LINK_STEPS;
    const left = 1 - along;
    const weights = [
      left * left * left,
      3 * left * left * along,
      3 * left * along * along,
      along * along * along,
    ] as const;
    const x =
      weights[0] * start.x +
      weights[1] * first.x +
      weights[2] * second.x +
      weights[3] * end.x;
    const y =
      weights[0] * start.y +
      weights[1] * first.y +
      weights[2] * second.y +
      weights[3] * end.y;
    if (
      x > area.left - margin &&
      x < area.right + margin &&
      y > area.top - margin &&
      y < area.bottom + margin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Where one line of text stands.
 * @param text - the text
 * @param x - where it starts
 * @param baseline - its baseline
 * @param advance - the width of one character
 * @returns its area
 */
function line(
  text: string,
  x: number,
  baseline: number,
  advance: number,
): Area {
  return {
    name: text,
    left: x,
    top: baseline - 11,
    right: x + text.length * advance,
    bottom: baseline + 3,
  };
}
