import type { AccessDecision, AccessRule, RefusalReason } from '../types.ts';

import { parseAddress } from './addressRange.ts';
import type { ResolvedLine, RuleSet, TokenProblem } from './ruleSet.ts';
import { lineOf } from './ruleSet.ts';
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
 * - With a token, the token's rule, from its addresses: a line that needs a
 *   token serves it. A token that is not known, has ended, is disabled or is
 *   for other addresses is refused, whatever the address may do without it.
 *   A rule naming the address more specifically than the token's rule, and
 *   refusing it there, refuses it with the token too.
 * - Else the rule naming its address by the most specific range, else
 *   everyone's: a line that needs a token refuses it.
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
  const about = { address: parsed?.toString() ?? address, route, part };
  const named = rules.namedBy(parsed, now);
  if (tokenHash === undefined) {
    const [rule = rules.everyone] = named;
    return decisionOf(about, rule, undefined);
  }
  const token = rules.tokens.get(tokenHash);
  const parent = token === undefined ? undefined : rules.parentOf(token);
  const problem = rules.tokenProblem(token, parsed, now);
  if (token === undefined || parent === undefined || problem !== undefined) {
    const sentence = problemSentence(problem ?? 'unknown', token, about);
    return refused(about, token ?? null, 'tokenRefused', sentence);
  }
  return (
    refusalAround(about, parent, named) ?? decisionOf(about, parent, token)
  );
}

type About = Pick<AccessDecision, 'address' | 'route' | 'part'>;

/**
 * Why a token is refused, for the operator.
 * @param problem - the reason
 * @param token - the token's rule; undefined for a token not known
 * @param about - what is asked
 * @returns the sentence
 */
function problemSentence(
  problem: TokenProblem,
  token: AccessRule | undefined,
  about: About,
): string {
  const name = `The token "${token?.label}"`;
  if (problem === 'ended') return `${name}, or its rule, has ended.`;
  if (problem === 'disabled') return `${name}, or its rule, is disabled.`;
  if (problem === 'otherAddress') return `${name} is not for ${about.address}.`;
  return 'This token is not known.';
}

/**
 * The refusal of a rule naming the address more specifically than a token's
 * rule: the token does not lift it.
 * @param about - what is asked
 * @param parent - the token's rule
 * @param named - the rules naming the address, the most specific first
 * @returns the refusal; undefined when none refuses
 */
function refusalAround(
  about: About,
  parent: AccessRule,
  named: Iterable<AccessRule>,
): AccessDecision | undefined {
  for (const rule of named) {
    if (rule.id === parent.id) return undefined;
    const said = lineOf(rule, about.route, about.part);
    if (said === undefined) continue;
    if (said.policy !== 'block') return undefined;
    const reason = `"${rule.label}" is refused, with a token too.`;
    return refused(about, rule, 'tokenRefused', reason, said);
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
 * @param rule - the rule, a token's rule when one is accepted
 * @param token - the token accepted; undefined when none is
 * @returns the decision
 */
function decisionOf(
  about: About,
  rule: AccessRule,
  token: AccessRule | undefined,
): AccessDecision {
  const decider = token ?? rule;
  const said = lineOf(rule, about.route, about.part);
  if (said === undefined) {
    return refused(
      about,
      decider,
      REFUSALS[decider.kind],
      'It allows nothing.',
    );
  }
  const name = nameOf(decider);
  if (said.policy === 'block') {
    // A token would not open it, so it does not need one.
    const line = { ...said, needsToken: false };
    const reason = `${name} is refused.`;
    return refused(about, decider, REFUSALS[decider.kind], reason, line);
  }
  if (said.needsToken && token === undefined) {
    const reason = `${name} serves it only with a token.`;
    return refused(about, rule, 'tokenNeeded', reason, said);
  }
  const isLimited = said.policy === 'limit';
  return {
    ...about,
    namedPart: said.part,
    needsToken: said.needsToken,
    rule: decider,
    verdict: said.policy,
    limits: said.limits,
    refusal: null,
    reason: isLimited
      ? `${name} is held to ${spellLimits(said.limits)}, ${scopeOf(decider)}.`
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

function scopeOf(rule: AccessRule): string {
  return rule.limitScope === 'address' ? 'each address' : 'all together';
}

function refused(
  about: About,
  rule: AccessRule | null,
  refusal: RefusalReason,
  reason: string,
  said?: ResolvedLine,
): AccessDecision {
  return {
    ...about,
    namedPart: said?.part ?? null,
    needsToken: said?.needsToken ?? false,
    rule,
    verdict: 'block',
    limits: [],
    refusal,
    reason,
  };
}
