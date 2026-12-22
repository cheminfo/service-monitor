import type {
  AccessPolicy,
  AccessRule,
  AccessRuleInput,
  GuardedRoute,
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
   * Whether the part needs a token.
   */
  needsToken: boolean;
  /**
   * Whether what it allows is for token holders only.
   */
  tokenOnly: boolean;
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
  const { addresses } = edited;
  const kind = edited.kind === 'everyone' ? 'everyone' : 'addresses';
  const every: RouteDraft = {
    route: null,
    part: null,
    needsToken: false,
    tokenOnly: false,
    policy: 'block',
    limits: {},
  };
  const rows = new Map([[rowName(every), every]]);
  for (const one of guarded) {
    rows.set(rowName(one), {
      ...one,
      tokenOnly: one.needsToken,
      policy: 'none',
      limits: {},
    });
  }
  for (const said of edited.routes ?? []) {
    const { route, part, policy, limits, tokenOnly = false } = said;
    const name = rowName({ route, part });
    const needsToken = rows.get(name)?.needsToken ?? false;
    rows.set(name, {
      route,
      part,
      needsToken,
      tokenOnly: needsToken && (tokenOnly || policy === 'block'),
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
    const { route, part, policy, limits: typed, tokenOnly } = row;
    if (policy === 'none') continue;
    const limits = policy === 'limit' ? limitsOfDraft(typed) : [];
    if (typeof limits === 'string') return limits;
    if (policy === 'limit' && limits.length === 0) {
      return `Type a number of requests for ${rowName({ route, part })}.`;
    }
    routes.push({
      route,
      part,
      policy,
      limits,
      ...(tokenOnly && policy !== 'block' ? { tokenOnly } : {}),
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
