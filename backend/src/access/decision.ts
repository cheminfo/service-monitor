import type { AccessDecision, AccessRule, RefusalReason } from '../types.ts';

import { parseAddress } from './addressRange.ts';
import type { RuleSet, TokenProblem } from './ruleSet.ts';
import { routeRuleOf, tokenPartRuleOf } from './ruleSet.ts';
import { spellLimits } from './spellLimits.ts';
import { openedBy } from './tokenRules.ts';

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
   * The part of the route it asks for.
   * @default undefined — none
   */
  part?: string;
  /**
   * The hash of the token it carries, from `hashToken`.
   * @default undefined — it carries none
   */
  tokenHash?: string;
}

/**
 * What the rules say of a request: one rule decides, and refuses what it does
 * not allow.
 *
 * - Its token's, on the line the token opens. A token that is not known, has
 *   ended, is disabled or is for other addresses is refused, whatever the
 *   address may do without it. A rule naming the address more specifically
 *   than the token's rule, and refusing it there, refuses it with the token
 *   too.
 * - Else the rule naming its address by the most specific range.
 * - Else everyone's.
 *
 * On a part that needs a token, the last two allow only what they say of the
 * part itself: a line for its route, or for every route, does not open it.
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
  const { address, route = null, part = null, tokenHash } = question;
  const parsed = parseAddress(address);
  const about = {
    address: parsed?.toString() ?? address,
    route,
    part,
    needsToken: rules.needsToken(route, part),
  };
  const named = rules.namedBy(parsed, now);
  if (tokenHash !== undefined) {
    const rule = rules.tokens.get(tokenHash);
    const problem = rules.tokenProblem(rule, parsed, now);
    if (rule === undefined || problem !== undefined) {
      const sentence = problemSentence(problem ?? 'unknown', rule, about);
      return refused(about, rule ?? null, 'tokenRefused', sentence);
    }
    const decision = decisionOf(about, rule);
    if (decision !== undefined) {
      return refusalAround(about, rule, named) ?? decision;
    }
  }
  const [rule = rules.everyone] = named;
  const decision = decisionOf(about, rule);
  if (decision !== undefined) return decision;
  if (!about.needsToken) return refusedBy(about, rule);
  return refused(about, rule, 'unlisted', `"${part}" needs a token.`);
}

type About = Pick<AccessDecision, 'address' | 'route' | 'part' | 'needsToken'>;

/**
 * Why a token is refused, for the operator.
 * @param problem - the reason
 * @param rule - the token's rule; undefined for a token not known
 * @param about - what is asked
 * @returns the sentence
 */
function problemSentence(
  problem: TokenProblem,
  rule: AccessRule | undefined,
  about: About,
): string {
  const name = `The token "${rule?.label}"`;
  if (problem === 'ended') return `${name}, or its rule, has ended.`;
  if (problem === 'disabled') return `${name}, or its rule, is disabled.`;
  if (problem === 'otherAddress') return `${name} is not for ${about.address}.`;
  return 'This token is not known.';
}

/**
 * The refusal of a rule naming the address more specifically than a token's
 * rule: the token does not lift it.
 * @param about - what is asked
 * @param token - the token's rule
 * @param named - the rules naming the address, the most specific first
 * @returns the refusal; undefined when none refuses
 */
function refusalAround(
  about: About,
  token: AccessRule,
  named: Iterable<AccessRule>,
): AccessDecision | undefined {
  for (const rule of named) {
    if (rule.id === token.parentId) return undefined;
    const said = openedBy(rule, about.route, about.part);
    if (said === undefined) continue;
    if (said.policy !== 'block') return undefined;
    const reason = `"${rule.label}" is refused, with a token too.`;
    return refused(about, rule, 'tokenRefused', reason);
  }
  return undefined;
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
 * @returns the decision; undefined when the rule does not cover what is asked
 */
function decisionOf(
  about: About,
  rule: AccessRule,
): AccessDecision | undefined {
  const { route, part, needsToken } = about;
  const said = (needsToken ? tokenPartRuleOf : routeRuleOf)(rule, route, part);
  if (said === undefined) return undefined;
  const namedPart = said.part;
  if (said.policy === 'block') return { ...refusedBy(about, rule), namedPart };
  const name = nameOf(rule);
  const isLimited = said.policy === 'limit';
  const scope = rule.limitScope === 'address' ? 'each address' : 'all together';
  return {
    ...about,
    namedPart,
    rule,
    verdict: said.policy,
    limits: said.limits,
    refusal: null,
    reason: isLimited
      ? `${name} is held to ${spellLimits(said.limits)}, ${scope}.`
      : `${name} is served without limit.`,
  };
}

function nameOf(rule: AccessRule): string {
  return {
    everyone: 'No rule names this address: everyone',
    addresses: `"${rule.label}"`,
    token: `The token "${rule.label}"`,
  }[rule.kind];
}

function refusedBy(about: About, rule: AccessRule): AccessDecision {
  const reason = `${nameOf(rule)} is refused.`;
  return refused(about, rule, REFUSALS[rule.kind], reason);
}

function refused(
  about: About,
  rule: AccessRule | null,
  refusal: RefusalReason,
  reason: string,
): AccessDecision {
  return {
    ...about,
    namedPart: null,
    rule,
    verdict: 'block',
    limits: [],
    refusal,
    reason,
  };
}
