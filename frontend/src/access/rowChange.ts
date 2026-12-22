import type { RouteDraft, RuleDraft } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';

/**
 * What is picked or typed in a row. A row keeps being for token holders only,
 * or not, until a pick says otherwise.
 */
export type RowChange =
  | (Partial<Pick<RouteDraft, 'tokenOnly'>> & Pick<RouteDraft, 'policy'>)
  | { windowMs: number; text: string };

/**
 * Change one row of a form.
 *
 * - A number typed holds the row to limits.
 * - A row held to limits without any starts from the ones it followed.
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
  let { policy, limits, tokenOnly } = known;
  if ('policy' in change) {
    ({ policy, tokenOnly = tokenOnly } = change);
    const followed = followedRow(draft, known);
    const isBare = Object.keys(limits).length === 0;
    if (policy === 'limit' && isBare && followed?.policy === 'limit') {
      ({ limits } = followed);
    }
  } else {
    policy = 'limit';
    limits = { ...limits, [change.windowMs]: change.text };
  }
  routes[index] = { ...known, policy, limits, tokenOnly };
  return { ...draft, routes };
}

/**
 * The row above that decides for one without a policy of its own: a part
 * follows its route, and a route the first row. On a part that needs a token,
 * it decides for whoever has one.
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
