import type {
  AccessPolicy,
  AccessRule,
  AccessRuleInput,
  AccessRuleKind,
  GuardedRoute,
  RateLimitScope,
  RouteRule,
  RouteRuleInput,
} from '../types.ts';

import type { LimitDraft } from './limitDraft.ts';
import { draftOfLimits, limitsOfDraft } from './limitDraft.ts';

/**
 * What a row of the form allows: a policy, or `none` for one that follows
 * another, as `followedRow` says, else leaves what it names to the next rule.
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
  /**
   * The part of the route; null for the row of the route itself.
   */
  part: string | null;
  /**
   * Whether the part needs a token.
   */
  needsToken: boolean;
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
 * What a new rule starts from.
 */
export interface NewRule {
  kind: 'addresses' | 'token';
  addresses: string[];
  /**
   * What it covers.
   * @default undefined — every route, held to limits to type
   */
  routes?: RouteRule[];
}

/**
 * The rule a form changes, or what a new one starts from.
 */
export type EditedRule = AccessRule | NewRule;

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
 * The fields a rule starts from: a row for every route, then one for each
 * route and each of its parts.
 * @param edited - the rule changed, or what a new one starts from
 * @param guarded - the routes the rules guard, and their parts
 * @returns the fields
 */
export function draftOfRule(
  edited: EditedRule,
  guarded: readonly GuardedRoute[],
): RuleDraft {
  const existing = 'id' in edited ? edited : undefined;
  const { kind, addresses } = edited;
  const every: RouteDraft = {
    route: null,
    part: null,
    needsToken: false,
    policy: edited.routes === undefined ? 'limit' : 'none',
    limits: {},
  };
  const rows = new Map([[rowName(every), every]]);
  for (const one of guarded) {
    rows.set(rowName(one), { ...one, policy: 'none', limits: {} });
  }
  for (const { route, part, policy, limits } of edited.routes ?? []) {
    const name = rowName({ route, part });
    const needsToken = rows.get(name)?.needsToken ?? false;
    rows.set(name, {
      route,
      part,
      needsToken,
      policy,
      limits: draftOfLimits(limits),
    });
  }
  const routes = [...rows.values()];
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
  for (const { route, part, policy, limits: typed } of draft.routes) {
    if (policy === 'none') continue;
    const limits = policy === 'limit' ? limitsOfDraft(typed) : [];
    if (typeof limits === 'string') return limits;
    if (policy === 'limit' && limits.length === 0) {
      return `Type a number of requests for ${rowName({ route, part })}.`;
    }
    routes.push({ route, part, policy, limits });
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
 * @param row - the row's route and part
 * @param change - what is picked or typed
 * @returns the fields
 */
export function changeRoute(
  draft: RuleDraft,
  row: Pick<RouteDraft, 'route' | 'part'>,
  change: { policy: RowPolicy } | { windowMs: number; text: string },
): RuleDraft {
  const routes = [...draft.routes];
  const name = rowName(row);
  const index = routes.findIndex((one) => rowName(one) === name);
  const known = routes[index];
  if (known === undefined) return draft;
  routes[index] =
    'policy' in change
      ? { ...known, policy: change.policy }
      : {
          ...known,
          policy: 'limit',
          limits: { ...known.limits, [change.windowMs]: change.text },
        };
  return { ...draft, routes };
}

/**
 * The row that decides for one without a policy of its own: a part follows its
 * route, and a route the first row.
 * @param draft - the fields
 * @param row - the row
 * @returns it; undefined when the rule says nothing of the row, as of a part that needs a token unless the rule is a token's
 */
export function followedRow(
  draft: RuleDraft,
  row: RouteDraft,
): RouteDraft | undefined {
  if (row.route === null) return undefined;
  if (row.needsToken && draft.kind !== 'token') return undefined;
  let followed: RouteDraft | undefined;
  for (const one of draft.routes) {
    if (one.policy === 'none' || one.part !== null) continue;
    if (one.route === null && followed === undefined) followed = one;
    if (row.part !== null && one.route === row.route) followed = one;
  }
  return followed;
}

/**
 * What a row is called in a sentence.
 * @param row - its route and its part
 * @returns the name: `/v1/items full`, or `every route`
 */
export function rowName(row: Pick<RouteDraft, 'route' | 'part'>): string {
  const { route, part } = row;
  if (route === null) return 'every route';
  return part === null ? route : `${route} ${part}`;
}
