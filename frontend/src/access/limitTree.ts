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
}

/**
 * Lay the rows of a form out as a tree: every route, under it each route, and
 * under each route its parts.
 * @param rows - the rows, in any order
 * @returns them, each one after the one it follows
 */
export function limitTree(rows: readonly RouteDraft[]): TreeLine[] {
  const lines: TreeLine[] = [];
  const byRoute = new Map<string, RouteDraft[]>();
  for (const row of rows) {
    if (row.route === null) {
      lines.push({ row, strokes: [] });
      continue;
    }
    const ofRoute = byRoute.get(row.route) ?? [];
    if (row.part === null) ofRoute.unshift(row);
    else ofRoute.push(row);
    byRoute.set(row.route, ofRoute);
  }
  const lastRoute = [...byRoute.keys()].at(-1);
  for (const [route, ofRoute] of byRoute) {
    const isLast = route === lastRoute;
    const lastPart = ofRoute.at(-1);
    for (const row of ofRoute) {
      lines.push({
        row,
        strokes:
          row.part === null
            ? [isLast ? 'end' : 'branch']
            : [isLast ? 'blank' : 'pass', row === lastPart ? 'end' : 'branch'],
      });
    }
  }
  return lines;
}

/**
 * A choice of a row.
 */
export interface RowChoice {
  /**
   * What tells it from the others of the row.
   */
  id: string;
  /**
   * What it sets the row to.
   */
  change: Pick<RouteDraft, 'policy' | 'tokenOnly'>;
  words: string;
}

/**
 * What a row may be set to, from nothing to everything.
 *
 * - A row that says nothing follows the one above it, named here.
 * - A part that needs a token follows it too, for whoever has one. Limits of
 *   its own are for them only, unless the choice says "without a token".
 * @param row - the row
 * @param above - the name of the row it follows; undefined for the first one
 * @returns the choices, the one of a row that says nothing first
 */
export function choicesOf(
  row: Pick<RouteDraft, 'needsToken'>,
  above: string | undefined,
): RowChoice[] {
  if (row.needsToken) {
    return [
      choice('block', true, `With a token, as ${above}`),
      choice('limit', true, 'With a token, at most'),
      choice('allow', true, 'With a token, unlimited'),
      choice('limit', false, 'Without a token, at most'),
      choice('allow', false, 'Without a token, unlimited'),
    ];
  }
  const own = [
    choice('block', false, 'Refused'),
    choice('limit', false, 'At most'),
    choice('allow', false, 'Unlimited'),
  ];
  return above === undefined
    ? own
    : [choice('none', false, `As ${above}`), ...own];
}

/**
 * Whether a row says nothing of its own, and follows the one above it. On a
 * part that needs a token, refusing whoever has none is what "needs a token"
 * means.
 * @param row - the row
 * @returns whether it does
 */
export function isFollowing(
  row: Pick<RouteDraft, 'needsToken' | 'policy'>,
): boolean {
  const { needsToken, policy } = row;
  return policy === 'none' || (needsToken && policy === 'block');
}

/**
 * The choice a row is set to.
 * @param row - the row
 * @returns its id
 */
export function choiceOf(
  row: Pick<RouteDraft, 'needsToken' | 'policy' | 'tokenOnly'>,
): string {
  const { needsToken, policy, tokenOnly } = row;
  return needsToken && isFollowing(row)
    ? idOf('block', true)
    : idOf(policy, tokenOnly);
}

function choice(
  policy: RowPolicy,
  tokenOnly: boolean,
  words: string,
): RowChoice {
  return { id: idOf(policy, tokenOnly), change: { policy, tokenOnly }, words };
}

function idOf(policy: RowPolicy, tokenOnly: boolean): string {
  return tokenOnly ? `token-${policy}` : policy;
}
