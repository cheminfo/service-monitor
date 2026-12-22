import type { RouteDraft, RuleDraft } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';

/**
 * What is picked, ticked or typed in a row.
 */
export type RowChange =
  | Pick<RouteDraft, 'policy'>
  | { needsToken: boolean }
  | { windowMs: number; text: string };

/**
 * Change one row of a form.
 *
 * - A number typed holds the row to limits.
 * - A row held to limits without any starts from the ones it followed.
 * - A token ticked as the row above says follows that row again.
 * @param draft - the fields
 * @param row - the row's route and part
 * @param change - what is picked or typed
 * @returns the fields
 */
export function changeRoute(
  draft: RuleDraft,
  row: Pick<RouteDraft, 'route' | 'part'>,
  change: RowChange,
): RuleDraft {
  const routes = [...draft.routes];
  const name = rowName(row);
  const index = routes.findIndex((one) => rowName(one) === name);
  const known = routes[index];
  if (known === undefined) return draft;
  let { policy, limits, needsToken } = known;
  if ('needsToken' in change) {
    const above = rowAbove(draft, known);
    const isAsAbove =
      above !== undefined && needsTokenOf(draft, above) === change.needsToken;
    needsToken = isAsAbove ? null : change.needsToken;
  } else if ('policy' in change) {
    ({ policy } = change);
    const followed = followedRow(draft, known);
    const isBare = Object.keys(limits).length === 0;
    if (policy === 'limit' && isBare && followed?.policy === 'limit') {
      ({ limits } = followed);
    }
  } else {
    policy = 'limit';
    limits = { ...limits, [change.windowMs]: change.text };
  }
  routes[index] = { ...known, policy, limits, needsToken };
  return { ...draft, routes };
}

/**
 * Where a row is added: a route, and a part of it or null.
 */
export interface RowPlace {
  route: string;
  part: string | null;
}

/**
 * Add a row for a route or a part of one. It says nothing of its own: it
 * follows the row above until it is changed.
 * @param draft - the fields
 * @param place - the route, and the part or null
 * @returns the fields; the same when the row is there already
 */
export function addRow(draft: RuleDraft, place: RowPlace): RuleDraft {
  const name = rowName(place);
  if (draft.routes.some((one) => rowName(one) === name)) return draft;
  const row: RouteDraft = {
    ...place,
    needsToken: null,
    policy: 'none',
    limits: {},
  };
  return { ...draft, routes: [...draft.routes, row] };
}

/**
 * Remove a row. The row for every route stays: there is always one.
 * @param draft - the fields
 * @param place - the row's route and part
 * @returns the fields
 */
export function removeRow(
  draft: RuleDraft,
  place: Pick<RouteDraft, 'route' | 'part'>,
): RuleDraft {
  if (place.route === null) return draft;
  const name = rowName(place);
  const routes = draft.routes.filter((one) => rowName(one) !== name);
  return { ...draft, routes };
}

/**
 * Whether a row serves only the holders of a token: what it says, else what
 * the row above it says.
 * @param draft - the fields
 * @param row - the row
 * @returns whether it does
 */
export function needsTokenOf(draft: RuleDraft, row: RouteDraft): boolean {
  if (row.needsToken !== null) return row.needsToken;
  const above = rowAbove(draft, row);
  return above === undefined ? false : needsTokenOf(draft, above);
}

/**
 * The row a row is under: a part is under its route, and a route under the
 * first row.
 * @param draft - the fields
 * @param row - the row
 * @returns it; undefined for the first row
 */
function rowAbove(
  draft: RuleDraft,
  row: Pick<RouteDraft, 'route' | 'part'>,
): RouteDraft | undefined {
  if (row.route === null) return undefined;
  const route = row.part === null ? null : row.route;
  return draft.routes.find((one) => one.route === route && one.part === null);
}

/**
 * The row above that decides for one without a policy of its own: a part
 * follows its route, and a route the first row.
 * @param draft - the fields
 * @param row - the row
 * @returns it; undefined for the first row, which follows none
 */
export function followedRow(
  draft: RuleDraft,
  row: RouteDraft,
): RouteDraft | undefined {
  if (row.route === null) return undefined;
  let followed: RouteDraft | undefined;
  for (const one of draft.routes) {
    if (one.policy === 'none' || one.part !== null) continue;
    if (one.route === null && followed === undefined) followed = one;
    if (row.part !== null && one.route === row.route) followed = one;
  }
  return followed;
}
