import type {
  AccessPolicy,
  AccessRule,
  AccessRuleInput,
  RateLimitScope,
  RouteRule,
  RouteRuleInput,
} from '../types.ts';

import { expiresAtOf } from './expiries.ts';
import type { LimitDraft } from './limitDraft.ts';
import { draftOfLimits, limitsOfDraft } from './limitDraft.ts';

/**
 * What a row of the form allows: a policy, or `none` for one that follows
 * another, as `followedRow` says. The first row always has a policy.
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
   * Whether it serves only the holders of a token; null for a row that
   * follows the one above it. The first row always says.
   */
  needsToken: boolean | null;
  policy: RowPolicy;
  limits: LimitDraft;
}

/**
 * A rule as a form holds it.
 */
export interface RuleDraft {
  kind: AccessRuleInput['kind'];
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
  kind: 'addresses';
  addresses: string[];
  /**
   * What it allows.
   * @default undefined — nothing yet
   */
  routes?: RouteRule[];
}

/**
 * The rule a form changes, or what a new one starts from.
 */
export type EditedRule = AccessRule | NewRule;

/**
 * The fields a rule starts from: a row for every route, then one for each line
 * the rule has. A line for another route or part is added on request.
 * @param edited - the rule changed, or what a new one starts from
 * @returns the fields
 */
export function draftOfRule(edited: EditedRule): RuleDraft {
  const existing = 'id' in edited ? edited : undefined;
  const { addresses } = edited;
  const kind = edited.kind === 'everyone' ? 'everyone' : 'addresses';
  const every: RouteDraft = {
    route: null,
    part: null,
    needsToken: false,
    policy: 'block',
    limits: {},
  };
  const rows = new Map([[rowName(every), every]]);
  for (const said of edited.routes ?? []) {
    const { route, part, policy, limits, needsToken } = said;
    const isEvery = route === null;
    rows.set(rowName({ route, part }), {
      route,
      part,
      needsToken: isEvery ? (needsToken ?? false) : needsToken,
      policy: policy ?? (isEvery ? 'block' : 'none'),
      limits: draftOfLimits(limits),
    });
  }
  const routes = [...rows.values()];
  return {
    kind,
    label: existing?.label ?? '',
    addresses: addresses.join('\n'),
    routes,
    limitScope: existing?.limitScope ?? 'address',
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
  for (const row of draft.routes) {
    const { route, part, policy, limits: typed, needsToken } = row;
    if (policy === 'none' && needsToken === null) continue;
    const limits = policy === 'limit' ? limitsOfDraft(typed) : [];
    if (typeof limits === 'string') return limits;
    if (policy === 'limit' && limits.length === 0) {
      return `Type a number of requests for ${rowName({ route, part })}.`;
    }
    routes.push({
      route,
      part,
      policy: policy === 'none' ? null : policy,
      limits,
      needsToken,
    });
  }
  const expiresAt =
    expiry === 'keep'
      ? 'id' in edited
        ? edited.expiresAt
        : null
      : expiresAtOf(expiry, now);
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
 * What a row is called in a sentence.
 * @param row - its route and its part
 * @returns the name: `/v1/items full`, or `every route`
 */
export function rowName(row: Pick<RouteDraft, 'route' | 'part'>): string {
  const { route, part } = row;
  if (route === null) return 'every route';
  return part === null ? route : `${route} ${part}`;
}
