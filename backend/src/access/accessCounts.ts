import { addCounts, emptyCounts } from '../requests/requestStatistics.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type {
  AccessCounts,
  AccessRule,
  AccessRuleView,
  AddressCheckResponse,
  RouteUsage,
} from '../types.ts';

import { callerOf } from './callerOf.ts';
import { routeRuleOf } from './ruleSet.ts';

/**
 * Every rule with the requests it decided in a period, and what is used now
 * of its limits.
 * @param store - the store
 * @param from - the start, in unix milliseconds
 * @param to - the end, in unix milliseconds
 * @param now - the current instant, in unix milliseconds
 * @returns the rules, in the order of `AccessRules.rules.list`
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
  for (const rule of store.access.rules.list()) {
    views.push({
      ...rule,
      counts: counts.get(rule.id) ?? noCounts(),
      usage: usageOf(store, rule, routes, now),
    });
  }
  return views;
}

/**
 * What the rules say of an address without a token on each route guarded, and
 * what it used there of its limits.
 * @param store - the store
 * @param address - the address
 * @param now - the current instant, in unix milliseconds
 * @returns the answer
 */
export function checkAddress(
  store: MonitorStore,
  address: string,
  now: number,
): AddressCheckResponse {
  const { access } = store;
  const routes: AddressCheckResponse['routes'] = [];
  let read = address;
  for (const route of access.routes()) {
    const decision = access.decide({ address, route }, now);
    const { rule, limits } = decision;
    read = decision.address;
    const usage =
      rule === null
        ? []
        : access.usage.read(callerOf(rule, read, route), limits, now);
    routes.push({ ...decision, route, usage });
  }
  return { address: read, routes };
}

/**
 * What is used now of the limits of a rule whose requests count together.
 * @param store - the store
 * @param rule - the rule
 * @param routes - the routes guarded
 * @param now - the current instant, in unix milliseconds
 * @returns the limits something is used of, route by route
 */
function usageOf(
  store: MonitorStore,
  rule: AccessRule,
  routes: readonly string[],
  now: number,
): RouteUsage[] {
  const usage: RouteUsage[] = [];
  if (rule.limitScope !== 'rule') return usage;
  for (const route of routes) {
    const limits = routeRuleOf(rule, route)?.limits ?? [];
    const caller = callerOf(rule, '', route);
    for (const used of store.access.usage.read(caller, limits, now)) {
      if (used.used > 0) usage.push({ route, ...used });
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
