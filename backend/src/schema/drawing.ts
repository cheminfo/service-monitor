import type {
  DrawingLayout,
  GroupLayout,
  SchemaDrawingOptions,
  SchemaGroup,
} from './drawingTypes.ts';
import { CHAR, GAP, LEFT, bottomOver, layOutGroup } from './layout.ts';
import type { Place } from './layoutTypes.ts';
import { MUTED } from './palette.ts';

/** The baseline of a frame's heading, below its top. */
export const HEADING_BASELINE = 30;
/** The baseline of the first note, below the top of its frame. */
export const NOTES_BASELINE = 54;
/** The space between two lines of notes, or of triggers. */
export const LINE = 20;

/** The top of the first frame, under the title and the legend. */
const FRAME_TOP = 92;
/** The space between two frames. */
const FRAME_GAP = 36;
/** The narrowest the drawing is, unless the options say otherwise. */
const DEFAULT_MIN_WIDTH = 1600;

/**
 * Lay the drawing out: the frames one under the other, each holding its boxes
 * where their places say, and its triggers.
 * @param options - what to draw
 * @returns where everything goes
 */
export function layOutDrawing(options: SchemaDrawingOptions): DrawingLayout {
  const { legend, minWidth = DEFAULT_MIN_WIDTH } = options;
  const groups: GroupLayout[] = [];
  let top = FRAME_TOP;
  for (const content of options.groups) {
    const group = layOutFrame(content, top, minWidth);
    groups.push(group);
    top = group.bottom + FRAME_GAP;
  }

  let right = LEFT + legend.length * CHAR;
  for (const group of groups) {
    for (const box of group.boxes.values()) {
      right = Math.max(right, box.x + box.width);
    }
    const { heading, lines, x } = group.triggers;
    if (lines.length > 0) {
      for (const line of [heading, ...lines]) {
        right = Math.max(right, x + line.length * CHAR);
      }
    }
    for (const note of group.notes) {
      right = Math.max(right, LEFT + note.length * CHAR);
    }
  }
  return {
    width: Math.max(minWidth, Math.ceil((right + 40) / 10) * 10),
    height: (groups.at(-1)?.bottom ?? FRAME_TOP) + 24,
    legend,
    groups,
  };
}

/**
 * Lay one frame out: its heading and notes, its boxes, and its triggers —
 * beside the notes when the list is no longer than they are and clears them,
 * under the boxes of the column furthest right otherwise.
 * @param content - what the frame holds
 * @param top - the top of the frame
 * @param minWidth - the narrowest the drawing is
 * @returns the frame, laid out
 */
function layOutFrame(
  content: SchemaGroup,
  top: number,
  minWidth: number,
): GroupLayout {
  const {
    heading,
    notes,
    schema,
    places,
    triggersHeading,
    external = false,
  } = content;
  const boxesTop = top + NOTES_BASELINE + (notes.length - 1) * LINE + 30;
  const boxes = layOutGroup(schema, places, {
    top: boxesTop,
    right: minWidth - LEFT,
    tint: MUTED,
  });

  const x = rightmostColumn(places);
  const count = schema.triggers.length;
  let listWidth = triggersHeading.length;
  for (const line of schema.triggers) {
    listWidth = Math.max(listWidth, line.length);
  }
  let notesRight = LEFT;
  for (const note of notes) {
    notesRight = Math.max(notesRight, LEFT + note.length * CHAR);
  }
  const besideNotes = count <= notes.length && x >= notesRight + GAP;
  const listTop = besideNotes
    ? top + NOTES_BASELINE - 40
    : bottomOver(boxes.values(), x, x + listWidth * CHAR, boxesTop - 36) + 36;
  const listBottom = count === 0 ? 0 : listTop + 40 + (count - 1) * LINE + 8;
  const boxesBottom = bottomOver(
    boxes.values(),
    0,
    Number.POSITIVE_INFINITY,
    boxesTop,
  );
  return {
    heading,
    notes,
    external,
    top,
    bottom: Math.max(boxesBottom, listBottom) + 28,
    boxes,
    triggers: {
      heading: triggersHeading,
      lines: schema.triggers,
      x,
      y: listTop,
    },
  };
}

/**
 * The left edge of the column of boxes furthest right.
 * @param places - where each table goes
 * @returns the edge, the left of the drawing when nothing has a place
 */
function rightmostColumn(places: ReadonlyMap<string, Place>): number {
  let x = LEFT;
  for (const place of places.values()) x = Math.max(x, place.x);
  return x;
}
