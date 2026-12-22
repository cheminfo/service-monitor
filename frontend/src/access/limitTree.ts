import type { RouteDraft, RowPolicy } from './ruleDraft.ts';

/**
 * A row of a form, in its place under the rows it follows.
 */
export interface TreeLine {
  row: RouteDraft;
  /**
   * The strokes drawn before its name, one for each level above it: a branch
   * that goes on below or ends here, or a branch that passes by.
   */
  strokes: ReadonlyArray<'branch' | 'end' | 'pass' | 'blank'>;
  /**
   * Whether its name says its route too: a part whose route has no row.
   */
  withRoute: boolean;
}

/**
 * Lay the rows of a form out as a tree: every route, under it each route, and
 * under each route its parts. A part whose route has no row stands under every
 * route, named with its route.
 * @param rows - the rows, in any order
 * @returns them, each one after the one it follows, the routes and the parts
 *   in the order of their names
 */
export function limitTree(rows: readonly RouteDraft[]): TreeLine[] {
  const lines: TreeLine[] = [];
  const byRoute = new Map<string, RouteDraft[]>();
  for (const row of rows) {
    if (row.route === null) {
      lines.push({ row, strokes: [], withRoute: false });
      continue;
    }
    const ofRoute = byRoute.get(row.route) ?? [];
    ofRoute.push(row);
    byRoute.set(row.route, ofRoute);
  }
  const routes = [...byRoute.keys()].toSorted();
  const placed: RouteDraft[][] = [];
  for (const route of routes) {
    const ofRoute = (byRoute.get(route) ?? []).toSorted(byPart);
    if (ofRoute[0]?.part === null) {
      placed.push(ofRoute);
    } else {
      for (const row of ofRoute) placed.push([row]);
    }
  }
  for (let index = 0; index < placed.length; index++) {
    const group = placed[index] ?? [];
    const isLast = index === placed.length - 1;
    const lastPart = group.at(-1);
    for (const row of group) {
      const isOwnRoute = row === group[0];
      lines.push({
        row,
        strokes: isOwnRoute
          ? [isLast ? 'end' : 'branch']
          : [isLast ? 'blank' : 'pass', row === lastPart ? 'end' : 'branch'],
        withRoute: isOwnRoute && row.part !== null,
      });
    }
  }
  return lines;
}

function byPart(a: RouteDraft, b: RouteDraft): number {
  if (a.part === b.part) return 0;
  if (a.part === null) return -1;
  if (b.part === null) return 1;
  return a.part.localeCompare(b.part);
}

/**
 * A choice of a row.
 */
export interface RowChoice {
  policy: RowPolicy;
  words: string;
}

/**
 * What a row may be set to, from nothing to everything. A row that says
 * nothing follows the one above it, named here.
 * @param above - the name of the row it follows; undefined for the first one
 * @returns the choices, the one of a row that says nothing first
 */
export function choicesOf(above: string | undefined): RowChoice[] {
  const own: RowChoice[] = [
    { policy: 'block', words: 'Refused' },
    { policy: 'limit', words: 'At most' },
    { policy: 'allow', words: 'Unlimited' },
  ];
  return above === undefined
    ? own
    : [{ policy: 'none', words: `As ${above}` }, ...own];
}
