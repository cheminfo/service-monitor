import ipaddr from 'ipaddr.js';

import type { AccessRule } from '../types.ts';

import { routeKey } from './guardedParts.ts';

/**
 * Whose requests count together on a route, or on a part the rule names.
 *
 * - Those of a whole rule, or of each address.
 * - An address counts the same under any rule but a token's, so a rule
 *   changed does not forget what was used.
 * - An IPv6 client is its /64, since it picks the rest itself.
 * @param rule - the rule that decides
 * @param address - the address, as the rules read it
 * @param route - the route as declared; null for none in particular
 * @param namedPart - the part of the route the rule names; null for the others, counted together
 * @returns the caller's key
 */
export function callerOf(
  rule: Pick<AccessRule, 'id' | 'kind' | 'limitScope'>,
  address: string,
  route: string | null,
  namedPart: string | null,
): string {
  const { id, kind, limitScope } = rule;
  const keys: string[] = [];
  if (limitScope === 'rule' || kind === 'token') keys.push(`rule:${id}`);
  if (limitScope === 'address') keys.push(`address:${networkOf(address)}`);
  if (route !== null) keys.push(routeKey(route, namedPart));
  return keys.join(' ');
}

function networkOf(address: string): string {
  if (!ipaddr.IPv6.isValid(address)) return address;
  const network = ipaddr.IPv6.networkAddressFromCIDR(`${address}/64`);
  return `${network.toString()}/64`;
}
