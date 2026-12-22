import type { AccessDecision, RateLimit, RefusalReason } from '../types.ts';

import { spellLimits } from './spellLimits.ts';

/**
 * What a refused client is answered.
 */
export interface RefusalReply {
  statusCode: 401 | 403 | 429;
  headers: Record<string, string>;
  body: {
    statusCode: number;
    error: string;
    /**
     * Why, in a sentence, then the text of the operator.
     */
    message: string;
    /**
     * Why, for a program.
     */
    refusal: RefusalReason;
  };
}

/**
 * The words a refusal is written with.
 */
export interface RefusalWords {
  /**
   * What the operator tells a refused client, after the reason.
   */
  text: string;
  /**
   * What the parts of the routes are, such as `algorithm`.
   */
  partName: string;
  /**
   * The route the client asked for, when it depends on the one that refuses.
   * @default undefined — the one that refuses
   */
  askedRoute?: string;
}

/**
 * The answer to a request the rules refuse. It says nothing of the rule, whose
 * label and note are the operator's own.
 *
 * - 403 for an address.
 * - 401 for a token, and for an address on a part that needs a token.
 * @param decision - the decision, of the `block` verdict
 * @param words - the words of the answer
 * @returns the answer
 */
export function blockedReply(
  decision: AccessDecision,
  words: RefusalWords,
): RefusalReply {
  const refusal = decision.refusal ?? 'blocked';
  const isToken = refusal === 'tokenRefused' || decision.needsToken;
  const statusCode = isToken ? 401 : 403;
  return {
    statusCode,
    headers: isToken ? { 'www-authenticate': 'Bearer' } : {},
    body: {
      statusCode,
      error: isToken ? 'Unauthorized' : 'Forbidden',
      message: `${sentenceOf(refusal, decision, words)} ${words.text}`,
      refusal,
    },
  };
}

/**
 * The answer to a request past a limit: 429, with when to try again.
 * @param decision - the decision, of the `limit` verdict
 * @param limit - the limit reached
 * @param waitMs - how long until it starts again, in milliseconds
 * @param words - the words of the answer
 * @returns the answer
 */
export function overLimitReply(
  decision: AccessDecision,
  limit: RateLimit,
  waitMs: number,
  words: RefusalWords,
): RefusalReply {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  const { address, route, rule } = decision;
  const isTogether = rule?.limitScope === 'rule';
  let who = address;
  if (rule?.kind === 'token') who = 'This token';
  else if (isTogether) who = `The network of ${address}`;
  const where = route === null ? '' : ` to ${placeOf(decision, words)}`;
  return {
    statusCode: 429,
    headers: { 'retry-after': String(seconds) },
    body: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: `${who} sent more than ${spellLimits([limit])}${where}, so this request was not answered. Try again in ${spellWait(seconds)}. ${words.text}`,
      refusal: 'limit',
    },
  };
}

function sentenceOf(
  refusal: RefusalReason,
  decision: AccessDecision,
  words: RefusalWords,
): string {
  const { address, needsToken } = decision;
  const route = placeOf(decision, words);
  if (needsToken && refusal !== 'tokenRefused') {
    return `${route} needs a token that opens it, sent as "Authorization: Bearer <token>".`;
  }
  if (refusal === 'unlisted') {
    return `${address} may not use ${route}: only the addresses this service knows and the holders of a token may.`;
  }
  if (refusal === 'tokenRefused') {
    return `This token does not open ${route} from ${address}: it is unknown, has ended, is disabled, or is not taken from this address.`;
  }
  return `Requests from ${address} to ${route} are refused.`;
}

/**
 * What a decision is about: the route, with its part when the rules treat it
 * apart, and the route asked for when it depends on that one.
 * @param decision - the decision
 * @param words - the words of the answer
 * @returns it: `/v1/items with mode full (used by /v1/report)`
 */
function placeOf(decision: AccessDecision, words: RefusalWords): string {
  const { route, part, namedPart, needsToken } = decision;
  if (route === null) return 'this route';
  const { partName, askedRoute = route } = words;
  const isApart = part !== null && (namedPart !== null || needsToken);
  const place = isApart ? `${route} with ${partName} ${part}` : route;
  return askedRoute === route ? place : `${place} (used by ${askedRoute})`;
}

/**
 * A wait in words: `45 s`, `12 min`, `5 h`, `3 days`, rounded up.
 * @param seconds - the wait, in seconds
 * @returns the words
 */
function spellWait(seconds: number): string {
  if (seconds < 120) return `${seconds} s`;
  if (seconds < 7200) return `${Math.ceil(seconds / 60)} min`;
  if (seconds < 172_800) return `${Math.ceil(seconds / 3600)} h`;
  return `${Math.ceil(seconds / 86_400)} days`;
}
