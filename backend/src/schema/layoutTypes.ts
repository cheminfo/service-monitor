import type { SchemaTable } from './schemaTypes.ts';

/**
 * Where a table goes, and the colour of its header.
 */
export interface Place {
  /** Its left edge: the boxes of one column share it. */
  x: number;
  /**
   * Its top, below the top of its group's boxes. A box sits lower when the one
   * above it in its column has grown into that place.
   */
  y: number;
  /** The colour of its header, any colour an SVG `fill` takes. */
  tint: string;
}

/**
 * Where a group's boxes go.
 */
export interface GroupArea {
  /** The top of the group's boxes. */
  top: number;
  /** The furthest right a box without a place may reach. */
  right: number;
  /** The colour of the header of a table without a place. */
  tint: string;
}

/**
 * One column of a table, as its row reads.
 */
export interface Row {
  name: string;
  type: string;
  /** `PK`, `FK→table`, `→database.table`, `UQ`, `NN`. */
  flags: string;
  /** Whether a flag points at another table, so is drawn in the link's colour. */
  linked: boolean;
  primaryKey: boolean;
}

/**
 * A box once laid out.
 */
export interface Box {
  table: SchemaTable;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The colour of its header. */
  tint: string;
  rows: Row[];
  /** The middle of each column's row, by column name. */
  rowY: Map<string, number>;
  /** The index lines, wrapped. */
  indexLines: string[];
}
