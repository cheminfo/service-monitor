import type {
  AccessPolicy,
  AccessRule,
  AccessRuleInput,
  AccessRuleKind,
  RateLimitScope,
  RouteRuleInput,
} from '../types.ts';

import type { LimitDraft } from './limitDraft.ts';
import { draftOfLimits, limitsOfDraft } from './limitDraft.ts';

/**
 * What a row of the form allows: a policy, or `none` for a route that follows
 * the first row, and for a first row that leaves the other routes to the next
 * rule.
 */
export type RowPolicy = AccessPolicy | 'none';

/**
 * What a rule allows on a route, as a form holds it.
 */
export interface RouteDraft {
  /**
   * The route; null for the first row, every route without one of its own.
   */
  route: string | null;
  policy: RowPolicy;
  limits: LimitDraft;
}

/**
 * A rule as a form holds it.
 */
export interface RuleDraft {
  kind: AccessRuleKind;
  label: string;
  /**
   * The ranges and host names, one a line.
   */
  addresses: string;
  routes: readonly RouteDraft[];
  limitScope: RateLimitScope;
  /**
   * The id of an expiry, or `keep` for the one the rule has.
   */
  expiry: string;
  note: string;
}

/**
 * The rule a form changes, or what a new one starts from.
 */
export type EditedRule =
  AccessRule | { kind: 'addresses' | 'token'; addresses: string[] };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * When a rule may end.
 */
export const EXPIRIES: ReadonlyArray<{
  value: string;
  label: string;
  ms: number;
}> = [
  { value: 'never', label: 'Never', ms: 0 },
  { value: 'hour', label: 'In an hour', ms: HOUR },
  { value: 'day', label: 'In a day', ms: DAY },
  { value: 'week', label: 'In a week', ms: 7 * DAY },
  { value: 'month', label: 'In 30 days', ms: 30 * DAY },
  { value: 'year', label: 'In a year', ms: 365 * DAY },
];

/**
 * The fields a rule starts from: a row for every route, then one for each.
 * @param edited - the rule changed, or what a new one starts from
 * @param guarded - the routes the rules guard
 * @returns the fields
 */
export function draftOfRule(
  edited: EditedRule,
  guarded: readonly string[],
): RuleDraft {
  const existing = 'id' in edited ? edited : undefined;
  const { kind, addresses } = edited;
  const said = new Map<string | null, RouteDraft>();
  for (const { route, policy, limits } of existing?.routes ?? []) {
    said.set(route, { route, policy, limits: draftOfLimits(limits) });
  }
  const names = new Set<string | null>([null, ...guarded, ...said.keys()]);
  const isNew = existing === undefined;
  const routes: RouteDraft[] = [];
  for (const route of names) {
    const policy = isNew && route === null ? 'limit' : 'none';
    routes.push(said.get(route) ?? { route, policy, limits: {} });
  }
  return {
    kind,
    label: existing?.label ?? '',
    addresses: addresses.join('\n'),
    routes,
    limitScope: existing?.limitScope ?? (kind === 'token' ? 'rule' : 'address'),
    expiry: existing?.expiresAt == null ? 'never' : 'keep',
    note: existing?.note ?? '',
  };
}

/**
 * What a form sends for a rule.
 * @param draft - the fields
 * @param edited - the rule changed, or what a new one started from
 * @param now - the current instant, in unix milliseconds
 * @returns the rule, or the sentence that says which field is wrong
 */
export function ruleOfDraft(
  draft: RuleDraft,
  edited: EditedRule,
  now: number,
): AccessRuleInput | string {
  const { kind, label, addresses, limitScope, note, expiry } = draft;
  const routes: RouteRuleInput[] = [];
  for (const { route, policy, limits: typed } of draft.routes) {
    if (policy === 'none') continue;
    const limits = policy === 'limit' ? limitsOfDraft(typed) : [];
    if (typeof limits === 'string') return limits;
    if (policy === 'limit' && limits.length === 0) {
      return `Type a number of requests for ${route ?? 'every route'}.`;
    }
    routes.push({ route, policy, limits });
  }
  if (routes.length === 0) return 'Say what the rule allows on one route.';
  let expiresAt: number | null = null;
  if (expiry === 'keep') {
    expiresAt = 'id' in edited ? edited.expiresAt : null;
  } else {
    const ms = EXPIRIES.find((one) => one.value === expiry)?.ms ?? 0;
    if (ms > 0) expiresAt = now + ms;
  }
  return {
    kind,
    label,
    addresses: addresses.split(/[\s,;]+/).filter(Boolean),
    routes,
    limitScope,
    note,
    expiresAt,
  };
}

/**
 * Change one row of a form. A number typed holds the row to limits.
 * @param draft - the fields
 * @param route - the row's route
 * @param change - what is picked or typed
 * @returns the fields
 */
export function changeRoute(
  draft: RuleDraft,
  route: string | null,
  change: { policy: RowPolicy } | { windowMs: number; text: string },
): RuleDraft {
  const routes = [...draft.routes];
  const index = routes.findIndex((one) => one.route === route);
  const row = routes[index];
  if (row === undefined) return draft;
  routes[index] =
    'policy' in change
      ? { ...row, policy: change.policy }
      : {
          ...row,
          policy: 'limit',
          limits: { ...row.limits, [change.windowMs]: change.text },
        };
  return { ...draft, routes };
}
