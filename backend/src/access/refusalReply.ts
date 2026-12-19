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
 * The answer to a request the rules refuse. It says nothing of the rule, whose
 * label and note are the operator's own.
 *
 * - 403 for an address.
 * - 401 for a token, and for an address on a route that needs a token.
 * @param decision - the decision, of the `block` verdict
 * @param text - what the operator tells a refused client
 * @param needsToken - whether the route needs a token
 * @returns the answer
 */
export function blockedReply(
  decision: AccessDecision,
  text: string,
  needsToken: boolean,
): RefusalReply {
  const refusal = decision.refusal ?? 'blocked';
  const isToken = refusal === 'tokenRefused' || needsToken;
  const statusCode = isToken ? 401 : 403;
  return {
    statusCode,
    headers: isToken ? { 'www-authenticate': 'Bearer' } : {},
    body: {
      statusCode,
      error: isToken ? 'Unauthorized' : 'Forbidden',
      message: `${sentenceOf(refusal, decision, needsToken)} ${text}`,
      refusal,
    },
  };
}

/**
 * The answer to a request past a limit: 429, with when to try again.
 * @param decision - the decision, of the `limit` verdict
 * @param limit - the limit reached
 * @param waitMs - how long until it starts again, in milliseconds
 * @param text - what the operator tells a refused client
 * @returns the answer
 */
export function overLimitReply(
  decision: AccessDecision,
  limit: RateLimit,
  waitMs: number,
  text: string,
): RefusalReply {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  const { address, route, rule } = decision;
  const isTogether = rule?.limitScope === 'rule';
  let who = address;
  if (rule?.kind === 'token') who = 'This token';
  else if (isTogether) who = `The network of ${address}`;
  const where = route === null ? '' : ` to ${route}`;
  return {
    statusCode: 429,
    headers: { 'retry-after': String(seconds) },
    body: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: `${who} sent more than ${spellLimits([limit])}${where}, so this request was not answered. Try again in ${spellWait(seconds)}. ${text}`,
      refusal: 'limit',
    },
  };
}

function sentenceOf(
  refusal: RefusalReason,
  decision: AccessDecision,
  needsToken: boolean,
): string {
  const { address } = decision;
  const route = decision.route ?? 'this route';
  if (needsToken && refusal !== 'tokenRefused') {
    return `${route} needs a token that opens it, sent as "Authorization: Bearer <token>".`;
  }
  if (refusal === 'unlisted') {
    return `${address} may not use ${route}: only the addresses this service knows and the holders of a token may.`;
  }
  if (refusal === 'tokenRefused') {
    return `This token does not open ${route} from ${address}: it is unknown, has ended, or is for other addresses or routes.`;
  }
  return `Requests from ${address} to ${route} are refused.`;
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
