import ipaddr from 'ipaddr.js';

/**
 * A range of addresses, parsed once.
 */
export interface ParsedRange {
  /**
   * The range as it is kept: its network address and its prefix.
   */
  cidr: string;
  kind: 'ipv4' | 'ipv6';
  network: ipaddr.IPv4 | ipaddr.IPv6;
  bits: number;
}

/**
 * Read a range written by an operator, as its network address and prefix.
 *
 * - A single address is a range of one: `/32`, or `/128` for IPv6.
 * - The host bits are cleared: `192.0.2.7/24` is kept as `192.0.2.0/24`.
 * - An IPv4 address mapped into IPv6 is read as IPv4.
 * @param text - the range, such as `192.0.2.0/24` or `2001:db8::/32`
 * @returns the range, or undefined when the text is not one
 */
export function parseRange(text: string): ParsedRange | undefined {
  const trimmed = text.trim();
  const slash = trimmed.indexOf('/');
  const addressText = slash === -1 ? trimmed : trimmed.slice(0, slash);
  if (!ipaddr.isValid(addressText)) return undefined;
  const address = ipaddr.process(addressText);
  const kind = address.kind();
  const maxBits = kind === 'ipv4' ? 32 : 128;
  let bits = maxBits;
  if (slash !== -1) {
    const bitsText = trimmed.slice(slash + 1);
    if (!/^\d{1,3}$/.test(bitsText)) return undefined;
    bits = Number(bitsText);
    // A mapped IPv4 address keeps its prefix only as an IPv4 one.
    if (kind === 'ipv4' && ipaddr.parse(addressText).kind() === 'ipv6') {
      bits -= 96;
    }
    if (bits < 0 || bits > maxBits) return undefined;
  }
  const network =
    kind === 'ipv4'
      ? ipaddr.IPv4.networkAddressFromCIDR(`${address.toString()}/${bits}`)
      : ipaddr.IPv6.networkAddressFromCIDR(`${address.toString()}/${bits}`);
  return { cidr: `${network.toString()}/${bits}`, kind, network, bits };
}

/**
 * Read a client's address as the rules compare it: an IPv4 address mapped
 * into IPv6, as a dual-stack server reports it, is read as IPv4.
 * @param text - the address
 * @returns it, or undefined when the text is not an address
 */
export function parseAddress(
  text: string,
): ipaddr.IPv4 | ipaddr.IPv6 | undefined {
  if (!ipaddr.isValid(text)) return undefined;
  return ipaddr.process(text);
}

/**
 * Whether an address falls in a range.
 * @param address - the address, from `parseAddress`
 * @param range - the range, from `parseRange`
 * @returns whether it does; never for an address of the other kind
 */
export function rangeHolds(
  address: ipaddr.IPv4 | ipaddr.IPv6,
  range: ParsedRange,
): boolean {
  if (address.kind() !== range.kind) return false;
  return address.match(range.network, range.bits);
}

/**
 * The most specific range an address falls in: the longest prefix.
 * @param address - the address, from `parseAddress`
 * @param ranges - the ranges, the most specific first
 * @returns its index, or -1 when it falls in none
 */
export function mostSpecificRange(
  address: ipaddr.IPv4 | ipaddr.IPv6,
  ranges: readonly ParsedRange[],
): number {
  for (let index = 0; index < ranges.length; index++) {
    if (rangeHolds(address, ranges[index] as ParsedRange)) return index;
  }
  return -1;
}

/**
 * Order ranges the most specific first, so `mostSpecificRange` stops at the
 * first that holds.
 * @param a - a range
 * @param b - another
 * @returns their order
 */
export function bySpecificity(a: ParsedRange, b: ParsedRange): number {
  // An IPv6 prefix covers 96 more bits than the IPv4 one of the same size.
  const aBits = a.kind === 'ipv4' ? a.bits + 96 : a.bits;
  const bBits = b.kind === 'ipv4' ? b.bits + 96 : b.bits;
  return bBits - aBits;
}
