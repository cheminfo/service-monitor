import ipaddr from 'ipaddr.js';

import type { AccessRule } from '../types.ts';

/**
 * Whose requests count together on a route.
 *
 * - Those of a whole rule, or of each address.
 * - An address counts the same under any rule but a token's, so a rule
 *   changed does not forget what was used.
 * - An IPv6 client is its /64, since it picks the rest itself.
 * @param rule - the rule that decides
 * @param address - the address, as the rules read it
 * @param route - the route as declared; null for none in particular
 * @returns the caller's key
 */
export function callerOf(
  rule: Pick<AccessRule, 'id' | 'kind' | 'limitScope'>,
  address: string,
  route: string | null,
): string {
  const { id, kind, limitScope } = rule;
  const parts: string[] = [];
  if (limitScope === 'rule' || kind === 'token') parts.push(`rule:${id}`);
  if (limitScope === 'address') parts.push(`address:${networkOf(address)}`);
  if (route !== null) parts.push(route);
  return parts.join(' ');
}

function networkOf(address: string): string {
  if (!ipaddr.IPv6.isValid(address)) return address;
  const network = ipaddr.IPv6.networkAddressFromCIDR(`${address}/64`);
  return `${network.toString()}/64`;
}
