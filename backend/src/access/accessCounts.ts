import { addCounts, emptyCounts } from '../requests/requestStatistics.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type {
  AccessCounts,
  AccessDecision,
  AccessRule,
  AccessRuleView,
  AddressCheckResponse,
  GuardedRoute,
  RouteUsage,
} from '../types.ts';

import { callerOf } from './callerOf.ts';
import { routeKey } from './guardedParts.ts';
import { lineOf } from './ruleSet.ts';

/**
 * Every rule with the requests it decided in a period, and what is used now
 * of its limits.
 * @param store - the store
 * @param from - the start, in unix milliseconds
 * @param to - the end, in unix milliseconds
 * @param now - the current instant, in unix milliseconds
 * @returns the rules, in the order they are tried
 */
export function viewRules(
  store: MonitorStore,
  from: number,
  to: number,
  now: number,
): AccessRuleView[] {
  const counts = new Map<number, AccessCounts>();
  for (const row of store.requests.ruleTotals(from, to)) {
    let sum = counts.get(row.ruleId);
    if (sum === undefined) {
      sum = noCounts();
      counts.set(row.ruleId, sum);
    }
    addCounts(sum, row);
    sum.blocked += row.blocked;
    sum.limited += row.limited;
    sum.addresses += 1;
    sum.lastAt = Math.max(sum.lastAt ?? 0, row.lastAt);
  }
  const routes = store.access.routes();
  const views: AccessRuleView[] = [];
  const ruleSet = store.access.readAgain(now);
  for (const rule of ruleSet.ordered) {
    const lines = rule.kind === 'token' ? ruleSet.parentOf(rule) : rule;
    views.push({
      ...rule,
      counts: counts.get(rule.id) ?? noCounts(),
      usage: lines ? usageOf(store, rule, lines, routes, now) : [],
    });
  }
  return views;
}

/**
 * What the rules say of an address on each route guarded, and what it used
 * there of its limits. A part is there only when the rules treat it otherwise
 * than its route: another rule, verdict or reason, or a token needed.
 * @param store - the store
 * @param address - the address
 * @param now - the current instant, in unix milliseconds
 * @param tokenHash - the hash of the token it sends, from `hashToken`
 * @returns the answer
 */
export function checkAddress(
  store: MonitorStore,
  address: string,
  now: number,
  tokenHash?: string,
): AddressCheckResponse {
  const { access } = store;
  const routes: AddressCheckResponse['routes'] = [];
  let read = address;
  let whole: AccessDecision | undefined;
  for (const { route, part } of access.routes()) {
    const decision = access.decide(
      { address, route, part: part ?? undefined, tokenHash },
      now,
    );
    const { rule, limits, namedPart, verdict, refusal, needsToken } = decision;
    read = decision.address;
    if (part === null) {
      whole = decision;
    } else if (
      namedPart === null &&
      whole?.rule?.id === rule?.id &&
      whole?.verdict === verdict &&
      whole?.refusal === refusal &&
      whole?.needsToken === needsToken
    ) {
      continue;
    }
    const usage =
      rule === null
        ? []
        : access.usage.read(
            callerOf(rule, read, route, namedPart),
            limits,
            now,
          );
    routes.push({ ...decision, route, usage });
  }
  return { address: read, routes };
}

/**
 * What is used now of the limits of a rule whose requests count together.
 * @param store - the store
 * @param rule - the rule
 * @param lines - the rule whose lines say the limits: a token's own rule
 * @param routes - the routes guarded, and their parts
 * @param now - the current instant, in unix milliseconds
 * @returns the limits something is used of, route by route
 */
function usageOf(
  store: MonitorStore,
  rule: AccessRule,
  lines: AccessRule,
  routes: readonly GuardedRoute[],
  now: number,
): RouteUsage[] {
  const usage: RouteUsage[] = [];
  if (rule.limitScope !== 'rule') return usage;
  const read = new Set<string>();
  for (const { route, part: asked } of routes) {
    const { limits = [], part = null } = lineOf(lines, route, asked) ?? {};
    const key = routeKey(route, part);
    if (read.has(key)) continue;
    read.add(key);
    const caller = callerOf(rule, '', route, part);
    for (const used of store.access.usage.read(caller, limits, now)) {
      if (used.used > 0) usage.push({ route, part, ...used });
    }
  }
  return usage;
}

function noCounts(): AccessCounts {
  return {
    ...emptyCounts(),
    blocked: 0,
    limited: 0,
    addresses: 0,
    lastAt: null,
  };
}
