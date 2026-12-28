import type { LinkCurve } from './drawShapes.ts';
import { linkCurve } from './drawShapes.ts';
import { NOTES_BASELINE } from './drawing.ts';
import { areaOf, intersects, runsThrough, textAreas } from './drawingAreas.ts';
import type { DrawingLayout } from './drawingTypes.ts';
import { LEFT } from './layout.ts';
import type { Box } from './layoutTypes.ts';

/** The space boxes keep from one another, and from the edge of their frame. */
const BOX_MARGIN = 20;
/** The space a line of text keeps from a box. */
const TEXT_MARGIN = 4;
/** The space a line of text keeps from a link. */
const LINK_MARGIN = 6;

/** A foreign key as it is drawn. */
interface Link {
  name: string;
  from: Box;
  to: Box;
  curve: LinkCurve['curve'];
}

/**
 * What reads badly in a laid-out drawing, so a test can fail when a table is
 * moved onto another: two boxes closer than 20px, a box out of its frame, a
 * foreign key running through a box it does not join, and a line of text
 * running into a box or a foreign key. It is geometry only: a layout can pass
 * it and still read badly, so look at the drawing too.
 * @param layout - the drawing, from `layOutDrawing`
 * @returns each problem, none when the layout is sound
 */
export function drawingProblems(layout: DrawingLayout): string[] {
  const boxes: Box[] = [];
  for (const group of layout.groups) {
    for (const box of group.boxes.values()) boxes.push(box);
  }
  const problems: string[] = [];
  boxesTooClose(boxes, problems);
  boxesOutOfTheirFrame(layout, problems);
  linksThroughBoxes(boxes, problems);
  textOverDrawing(layout, boxes, problems);
  return problems;
}

/**
 * Report the pairs of boxes that come closer than the margin.
 * @param boxes - every box
 * @param problems - where each problem is reported
 */
function boxesTooClose(boxes: readonly Box[], problems: string[]): void {
  for (const [i, box] of boxes.entries()) {
    const area = areaOf(box);
    for (let j = i + 1; j < boxes.length; j++) {
      const other = boxes[j];
      if (other !== undefined && intersects(area, areaOf(other), BOX_MARGIN)) {
        problems.push(
          `${box.table.name} and ${other.table.name} are closer than ${BOX_MARGIN}px`,
        );
      }
    }
  }
}

/**
 * Report the boxes that stand outside their frame, or too close to its edge.
 * @param layout - the drawing
 * @param problems - where each problem is reported
 */
function boxesOutOfTheirFrame(layout: DrawingLayout, problems: string[]): void {
  for (const group of layout.groups) {
    for (const box of group.boxes.values()) {
      const area = areaOf(box);
      if (
        area.left < LEFT ||
        area.right > layout.width - LEFT ||
        area.top < group.top + NOTES_BASELINE ||
        area.bottom > group.bottom - BOX_MARGIN
      ) {
        problems.push(`${box.table.name} is out of its frame`);
      }
    }
  }
}

/**
 * Report the foreign keys that run through a box they do not join.
 * @param boxes - every box
 * @param problems - where each problem is reported
 */
function linksThroughBoxes(boxes: readonly Box[], problems: string[]): void {
  for (const link of linksOf(boxes)) {
    for (const box of boxes) {
      if (box === link.from || box === link.to) continue;
      if (runsThrough(link.curve, areaOf(box), -1)) {
        problems.push(`${link.name} runs through ${box.table.name}`);
      }
    }
  }
}

/**
 * Report the lines of text outside the boxes that run into a box or a link.
 * @param layout - the drawing
 * @param boxes - every box
 * @param problems - where each problem is reported
 */
function textOverDrawing(
  layout: DrawingLayout,
  boxes: readonly Box[],
  problems: string[],
): void {
  const links = linksOf(boxes);
  for (const text of textAreas(layout)) {
    for (const box of boxes) {
      if (intersects(text, areaOf(box), TEXT_MARGIN)) {
        problems.push(`"${text.name}" runs into ${box.table.name}`);
      }
    }
    for (const link of links) {
      if (runsThrough(link.curve, text, LINK_MARGIN)) {
        problems.push(`"${text.name}" runs into ${link.name}`);
      }
    }
  }
}

/**
 * Every foreign key of the drawing, across the frames too.
 * @param boxes - every box
 * @returns the links, as they are drawn
 */
function linksOf(boxes: readonly Box[]): Link[] {
  const byName = new Map<string, Box>();
  for (const box of boxes) byName.set(box.table.name, box);
  const links: Link[] = [];
  for (const from of boxes) {
    for (const column of from.table.columns) {
      const to =
        column.references === undefined
          ? undefined
          : byName.get(column.references);
      if (to === undefined) continue;
      links.push({
        name: `${from.table.name}.${column.name} → ${to.table.name}`,
        from,
        to,
        curve: linkCurve(from, column, to).curve,
      });
    }
  }
  return links;
}
