import type { FastifyRequest } from 'fastify';

/**
 * What every token starts with, so an `Authorization` header meant for the
 * host, such as its operator's own token, is never taken for one.
 */
export const TOKEN_PREFIX = 'sat_';

/**
 * How many of a token's last characters are kept to tell it from the others.
 */
const HINT_LENGTH = 4;

/**
 * Make a token: 256 random bits after the prefix.
 * @returns the token, its hash, and its last characters
 */
export async function createToken(): Promise<{
  token: string;
  hash: string;
  hint: string;
}> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = `${TOKEN_PREFIX}${Buffer.from(bytes).toString('base64url')}`;
  return {
    token,
    hash: await hashToken(token),
    hint: token.slice(-HINT_LENGTH),
  };
}

/**
 * The hash a token is kept and looked up by. A token is random and long, so a
 * plain SHA-256 cannot be searched back.
 * @param token - the token
 * @returns its SHA-256, in hexadecimal
 */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token),
  );
  return Buffer.from(digest).toString('hex');
}

/**
 * The token a request carries, as `Authorization: Bearer <token>`.
 * @param request - the request
 * @returns it, or undefined when the request carries none of ours
 */
export function presentedToken(request: FastifyRequest): string | undefined {
  const match = /^Bearer +(?<token>\S+)$/i.exec(
    request.headers.authorization ?? '',
  );
  const token = match?.groups?.token;
  return token?.startsWith(TOKEN_PREFIX) ? token : undefined;
}
