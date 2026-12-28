import type { Box, Place } from './layoutTypes.ts';
import type { Schema } from './schemaTypes.ts';

/**
 * A piece of the drawing's title, in a colour of its own: a site writes its
 * name in its two colours.
 */
export interface TitleSpan {
  text: string;
  /** Any colour an SVG `fill` takes. */
  color: string;
}

/**
 * One frame of the drawing: the tables of one owner of the database file.
 */
export interface SchemaGroup {
  /** The frame's heading. */
  heading: string;
  /** The lines under the heading. */
  notes: readonly string[];
  /** What its tables and triggers are. */
  schema: Schema;
  /**
   * Where each table goes, and the colour of its header. The boxes of a column
   * stack in the order of the map. A table with no place is drawn in rows under
   * the others, so a table the drawing does not know yet is shown, not lost.
   */
  places: ReadonlyMap<string, Place>;
  /**
   * The heading of the list of triggers, drawn when the group has any: under
   * the boxes of the column furthest right, or beside the notes when the list
   * is no longer than they are and clears them.
   */
  triggersHeading: string;
  /**
   * Whether a library creates and migrates these tables rather than the host's
   * migrations: the frame is then dotted.
   * @default false
   */
  external?: boolean;
}

/**
 * What to draw: the groups of a database file, one frame each, from the top.
 */
export interface SchemaDrawingOptions {
  /** The name of the site, in its colours, before ` — database schema`. */
  title: readonly TitleSpan[];
  /** The line under the title: how it is drawn, and what its flags mean. */
  legend: string;
  /** The colour of a foreign key's line, and of the flags that point along it. */
  linkColor: string;
  /**
   * The frames, from the top. A foreign key is drawn from a group to a table of
   * another one too.
   */
  groups: readonly SchemaGroup[];
  /**
   * The narrowest the drawing is, and where a table without a place wraps to
   * the next row.
   * @default 1600
   */
  minWidth?: number;
}

/**
 * One frame, laid out.
 */
export interface GroupLayout {
  heading: string;
  /** The lines under the heading. */
  notes: readonly string[];
  /** Whether its frame is dotted. */
  external: boolean;
  /** The top of its frame. */
  top: number;
  /** The bottom of its frame. */
  bottom: number;
  boxes: Map<string, Box>;
  /** Its triggers: the heading's baseline is 16 below `y`, the first line's 40. */
  triggers: { heading: string; lines: string[]; x: number; y: number };
}

/**
 * The drawing, laid out.
 */
export interface DrawingLayout {
  width: number;
  height: number;
  /** The legend, under the title. */
  legend: string;
  /** The frames, from the top. */
  groups: GroupLayout[];
}
