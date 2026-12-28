import { MONO, SANS, drawBox, drawLink, drawViewLink } from './drawShapes.ts';
import {
  HEADING_BASELINE,
  LINE,
  NOTES_BASELINE,
  layOutDrawing,
} from './drawing.ts';
import type {
  GroupLayout,
  SchemaDrawingOptions,
  TitleSpan,
} from './drawingTypes.ts';
import { escapeXml } from './escapeXml.ts';
import { LEFT } from './layout.ts';
import type { Box } from './layoutTypes.ts';
import { BORDER_STRONG, FAINT, INK, MUTED, SUNKEN } from './palette.ts';

/**
 * What the flags of a row mean, for the legend: write it into
 * `SchemaDrawingOptions.legend` so the legend names every flag the boxes use.
 */
export const FLAGS_LEGEND =
  'PK primary key · FK foreign key · UQ unique · NN not null';

/**
 * Draw a database file as a standalone SVG: one frame per group of tables, one
 * box per table and view, a line from every foreign key to the key it points
 * at, across the frames too, and the list of each group's triggers. The same
 * options always draw the same bytes, so a drawing kept in a repository can be
 * compared with what a test draws today.
 * @param options - the groups, their places, the title and the legend
 * @returns the SVG document
 */
export function drawSchema(options: SchemaDrawingOptions): string {
  const { title, linkColor } = options;
  const { width, height, legend, groups } = layOutDrawing(options);
  const boxes = new Map<string, Box>();
  for (const group of groups) {
    for (const [name, box] of group.boxes) boxes.set(name, box);
  }
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${SUNKEN}"/>`,
    `<text x="${LEFT}" y="44" ${SANS} font-size="22" font-weight="700">${titleSpans(title)}<tspan fill="${INK}"> — database schema</tspan></text>`,
    `<text x="${LEFT}" y="68" ${MONO} fill="${MUTED}">${escapeXml(legend)}</text>`,
  ];
  for (const group of groups) out.push(drawFrame(group, width));
  out.push(...drawLinks(boxes, linkColor));
  for (const group of groups) {
    for (const box of group.boxes.values()) out.push(drawBox(box, linkColor));
  }
  for (const group of groups) out.push(...drawTriggers(group));
  out.push('</svg>', '');
  return out.join('\n');
}

/**
 * The title's pieces, each in its colour.
 * @param title - the pieces
 * @returns the SVG spans
 */
function titleSpans(title: readonly TitleSpan[]): string {
  let spans = '';
  for (const { text, color } of title) {
    spans += `<tspan fill="${color}">${escapeXml(text)}</tspan>`;
  }
  return spans;
}

/**
 * Draw a group's frame, dotted when a library owns the tables, its heading and
 * its notes.
 * @param group - the group
 * @param width - the drawing's width
 * @returns the SVG for them
 */
function drawFrame(group: GroupLayout, width: number): string {
  const { top, bottom, heading, notes, external } = group;
  const stroke = external
    ? `stroke="${FAINT}" stroke-width="2" stroke-dasharray="0.1 6" stroke-linecap="round"`
    : `stroke="${BORDER_STRONG}"`;
  const out = [
    `<rect x="20" y="${top}" width="${width - 40}" height="${bottom - top}" rx="16" fill="none" ${stroke}/>`,
    `<text x="${LEFT}" y="${top + HEADING_BASELINE}" ${SANS} font-size="16" font-weight="700" fill="${INK}">${escapeXml(heading)}</text>`,
  ];
  for (const [i, note] of notes.entries()) {
    out.push(
      `<text x="${LEFT}" y="${top + NOTES_BASELINE + i * LINE}" ${MONO} fill="${MUTED}">${escapeXml(note)}</text>`,
    );
  }
  return out.join('\n');
}

/**
 * Draw the foreign keys, and what the views read.
 * @param boxes - every box, by table
 * @param linkColor - the colour of the lines
 * @returns the SVG for each line
 */
function drawLinks(
  boxes: ReadonlyMap<string, Box>,
  linkColor: string,
): string[] {
  const links: string[] = [];
  for (const box of boxes.values()) {
    for (const column of box.table.columns) {
      const target =
        column.references === undefined
          ? undefined
          : boxes.get(column.references);
      if (target !== undefined) {
        links.push(drawLink(box, column, target, linkColor));
      }
    }
    const read =
      box.table.from === undefined ? undefined : boxes.get(box.table.from);
    if (read !== undefined) links.push(drawViewLink(box, read));
  }
  return links;
}

/**
 * List a group's triggers.
 * @param group - the group
 * @returns the SVG for the list, nothing when it has none
 */
function drawTriggers(group: GroupLayout): string[] {
  const { heading, lines, x, y } = group.triggers;
  if (lines.length === 0) return [];
  const out = [
    `<text x="${x}" y="${y + 16}" ${MONO} font-weight="700" fill="${INK}">${escapeXml(heading)}</text>`,
  ];
  for (const [i, line] of lines.entries()) {
    out.push(
      `<text x="${x}" y="${y + 40 + i * LINE}" ${MONO} fill="${MUTED}">${escapeXml(line)}</text>`,
    );
  }
  return out;
}
