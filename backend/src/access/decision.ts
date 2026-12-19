import type { AccessDecision, AccessRule, RefusalReason } from '../types.ts';

import { parseAddress } from './addressRange.ts';
import type { RuleSet } from './ruleSet.ts';
import { hasEnded, routeRuleOf, tokenRouteRuleOf } from './ruleSet.ts';
import { spellLimits } from './spellLimits.ts';

/**
 * What a request asks.
 */
export interface AccessQuestion {
  /**
   * The client's address.
   */
  address: string;
  /**
   * The route as declared.
   * @default undefined — none in particular
   */
  route?: string;
  /**
   * The hash of the token it carries, from `hashToken`.
   * @default undefined — it carries none
   */
  tokenHash?: string;
}

/**
 * What the rules say of a request: the first rule that covers its route
 * decides.
 *
 * - Its token's. A token that is not known, has ended, or is for other
 *   addresses is refused, whatever the address may do without it.
 * - The rules naming its address, the most specific range first.
 * - Everyone's.
 *
 * On a route that needs a token, the last two count only when they name the
 * route: "every route" does not open it, and without such a rule it is refused.
 * @param rules - the rules
 * @param question - the request
 * @param now - the current instant, in unix milliseconds
 * @returns the decision
 */
export function decisionFor(
  rules: RuleSet,
  question: AccessQuestion,
  now: number,
): AccessDecision {
  const { address, route = null, tokenHash } = question;
  const parsed = parseAddress(address);
  const about = {
    address: parsed?.toString() ?? address,
    route,
    needsToken: route !== null && rules.tokenRoutes.has(route),
  };
  if (tokenHash !== undefined) {
    const rule = rules.tokens.get(tokenHash) ?? null;
    const name = `The token "${rule?.label}"`;
    let problem: string | undefined;
    if (rule === null) {
      problem = 'This token is not known.';
    } else if (hasEnded(rule, now)) {
      problem = `${name} has ended.`;
    } else if (!rules.takesFrom(rule, parsed)) {
      problem = `${name} is not for ${about.address}.`;
    }
    if (rule === null || problem !== undefined) {
      return refused(about, rule, 'tokenRefused', problem ?? '');
    }
    const decision = decisionOf(about, rule);
    if (decision !== undefined) return decision;
  }
  const named = rules.namedBy(parsed, now);
  for (const rule of [...named, rules.everyone]) {
    const decision = decisionOf(about, rule);
    if (decision !== undefined) return decision;
  }
  if (!about.needsToken) throw new Error('everyone has a rule everywhere');
  const [rule = rules.everyone] = named;
  return refused(about, rule, 'unlisted', 'This route needs a token.');
}

interface About {
  address: string;
  route: string | null;
  /**
   * Whether the route needs a token.
   */
  needsToken: boolean;
}

const REFUSALS: Readonly<Record<AccessRule['kind'], RefusalReason>> = {
  everyone: 'unlisted',
  addresses: 'blocked',
  token: 'tokenRefused',
};

/**
 * What one rule says of a request.
 * @param about - what is asked
 * @param rule - the rule
 * @returns the decision; undefined when the rule does not cover the route
 */
function decisionOf(
  about: About,
  rule: AccessRule,
): AccessDecision | undefined {
  const { address, route, needsToken } = about;
  const said =
    needsToken && route !== null
      ? tokenRouteRuleOf(rule, route)
      : routeRuleOf(rule, route);
  if (said === undefined) return undefined;
  const name = {
    everyone: 'No rule names this address: everyone',
    addresses: `"${rule.label}"`,
    token: `The token "${rule.label}"`,
  }[rule.kind];
  if (said.policy === 'block') {
    return refused(about, rule, REFUSALS[rule.kind], `${name} is refused.`);
  }
  const isLimited = said.policy === 'limit';
  const scope = rule.limitScope === 'address' ? 'each address' : 'all together';
  return {
    address,
    route,
    rule,
    verdict: said.policy,
    limits: said.limits,
    refusal: null,
    reason: isLimited
      ? `${name} is held to ${spellLimits(said.limits)}, ${scope}.`
      : `${name} is served without limit.`,
  };
}

function refused(
  about: About,
  rule: AccessRule | null,
  refusal: RefusalReason,
  reason: string,
): AccessDecision {
  const { address, route } = about;
  return {
    address,
    route,
    rule,
    verdict: 'block',
    limits: [],
    refusal,
    reason,
  };
}
