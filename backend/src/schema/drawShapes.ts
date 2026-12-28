import { escapeXml } from './escapeXml.ts';
import { HEADER, ROW } from './layout.ts';
import type { Box } from './layoutTypes.ts';
import { BORDER, BORDER_STRONG, FAINT, INK, MUTED, WHITE } from './palette.ts';
import type { SchemaColumn, SchemaTable } from './schemaTypes.ts';

/** The font of the boxes and of the notes. */
export const MONO = `font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12"`;
/** The font of the title and of the headings. */
export const SANS = `font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"`;

/** A point of the drawing. */
export interface Point {
  x: number;
  y: number;
}

/** The cubic Bézier a foreign key is drawn along, and the way its arrow points. */
export interface LinkCurve {
  curve: [Point, Point, Point, Point];
  pointing: 'left' | 'right';
}

/**
 * Draw one box.
 * @param box - the box
 * @param linkColor - the colour of the flags that point along a link
 * @returns the SVG for it
 */
export function drawBox(box: Box, linkColor: string): string {
  const { table, x, y, width, height, tint, rows, indexLines } = box;
  const dashed = table.kind === 'view' ? ' stroke-dasharray="5 4"' : '';
  const out = [
    `<g>`,
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="${WHITE}" stroke="${BORDER_STRONG}"${dashed}/>`,
    `<path d="M${x} ${y + HEADER}V${y + 10}a10 10 0 0 1 10 -10H${x + width - 10}a10 10 0 0 1 10 10V${y + HEADER}Z" fill="${tint}"/>`,
    `<text x="${x + 12}" y="${y + 20}" ${MONO} font-weight="700" fill="${WHITE}">${escapeXml(table.name)}${table.kind === 'view' ? '  (view)' : ''}<tspan font-weight="400" fill-opacity="0.85">  ${escapeXml(table.options.join(', '))}</tspan></text>`,
  ];
  for (const [i, row] of rows.entries()) {
    const rowTop = y + HEADER + i * ROW + 6;
    const weight = row.primaryKey ? ' font-weight="700"' : '';
    out.push(
      `<text x="${x + 12}" y="${rowTop + 13}" ${MONO}${weight} fill="${INK}">${escapeXml(row.name)}<tspan fill="${FAINT}">  ${escapeXml(row.type)}</tspan><tspan fill="${row.linked ? linkColor : MUTED}">  ${escapeXml(row.flags)}</tspan></text>`,
    );
  }
  const indexTop = y + HEADER + rows.length * ROW + 10;
  if (indexLines.length > 0) {
    out.push(
      `<line x1="${x}" x2="${x + width}" y1="${indexTop}" y2="${indexTop}" stroke="${BORDER}"/>`,
    );
  }
  for (const [i, line] of indexLines.entries()) {
    out.push(
      `<text x="${x + 12}" y="${indexTop + 14 + i * ROW}" ${MONO} fill="${MUTED}" xml:space="preserve">${escapeXml(line)}</text>`,
    );
  }
  out.push('</g>');
  return out.join('\n');
}

/**
 * The curve a foreign key is drawn along, from its row to the key it points
 * at: two boxes in one column are joined along their left edges, bulging out,
 * and two boxes side by side from the facing edges.
 * @param from - the box holding the foreign key
 * @param column - the foreign key
 * @param to - the box it points at
 * @returns the curve's four points, and which way its arrow points
 */
export function linkCurve(from: Box, column: SchemaColumn, to: Box): LinkCurve {
  const key = firstKey(to.table);
  const startY = from.rowY.get(column.name) ?? from.y;
  const endY = to.rowY.get(key) ?? to.y;
  if (Math.abs(to.x - from.x) < 50) {
    const x = Math.min(from.x, to.x);
    return {
      curve: [
        { x, y: startY },
        { x: x - 60, y: startY },
        { x: x - 60, y: endY },
        { x, y: endY },
      ],
      pointing: 'right',
    };
  }
  const rightward = to.x > from.x;
  const startX = rightward ? from.x + from.width : from.x;
  const endX = rightward ? to.x : to.x + to.width;
  const bend = rightward ? 40 : -40;
  return {
    curve: [
      { x: startX, y: startY },
      { x: startX + bend, y: startY },
      { x: endX - bend, y: endY },
      { x: endX, y: endY },
    ],
    pointing: rightward ? 'right' : 'left',
  };
}

/**
 * Draw a foreign key, from its row to the key it points at.
 * @param from - the box holding the foreign key
 * @param column - the foreign key
 * @param to - the box it points at
 * @param linkColor - the colour of the line
 * @returns the SVG for the line
 */
export function drawLink(
  from: Box,
  column: SchemaColumn,
  to: Box,
  linkColor: string,
): string {
  const { curve, pointing } = linkCurve(from, column, to);
  const [start, first, second, end] = curve;
  return [
    `<path d="M${start.x} ${start.y}C${first.x} ${first.y} ${second.x} ${second.y} ${end.x} ${end.y}" fill="none" stroke="${linkColor}" stroke-width="1.6"/>`,
    ...linkEnds(start, end, pointing, linkColor),
  ].join('\n');
}

/**
 * Draw what a view reads.
 * @param view - the view's box
 * @param table - the table it reads
 * @returns the SVG for the line
 */
export function drawViewLink(view: Box, table: Box): string {
  const x = view.x + 40;
  return `<path d="M${x} ${table.y + table.height}V${view.y}" stroke="${FAINT}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
}

/**
 * The first column of a table's primary key, which a foreign key points at.
 * @param table - the table
 * @returns its name, `id` when the table declares none
 */
function firstKey(table: SchemaTable): string {
  for (const column of table.columns) {
    if (column.primaryKey) return column.name;
  }
  return 'id';
}

/**
 * The two ends of a link: a dot where it leaves, an arrow where it arrives.
 * @param start - where it leaves
 * @param end - where it arrives
 * @param pointing - which way the arrow points
 * @param linkColor - the colour of both
 * @returns the SVG for both
 */
function linkEnds(
  start: Point,
  end: Point,
  pointing: 'left' | 'right',
  linkColor: string,
): string[] {
  return [
    `<circle cx="${start.x}" cy="${start.y}" r="3.5" fill="${linkColor}"/>`,
    `<path d="M${end.x} ${end.y}l${pointing === 'right' ? -9 : 9} -5v10Z" fill="${linkColor}"/>`,
  ];
}
