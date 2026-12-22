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
  // The short forms are refused: `192.0.2` would be read as `192.0.0.2`.
  if (
    !ipaddr.IPv4.isValidFourPartDecimal(addressText) &&
    !ipaddr.IPv6.isValid(addressText)
  ) {
    return undefined;
  }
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
 * Whether two ranges share an address: one then holds the other.
 * @param a - a range
 * @param b - another
 * @returns whether they do
 */
export function rangesMeet(a: ParsedRange, b: ParsedRange): boolean {
  return rangeHolds(a.network, b) || rangeHolds(b.network, a);
}

/**
 * Order ranges the most specific first: the longest prefix.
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

/**
 * The most specific range an address is held to when it is the one a host
 * name stands for: the address itself, or the /64 of an IPv6 one, whose
 * machines pick the rest themselves.
 * @param address - the address
 * @returns the range, or undefined when the text is not an address
 */
export function hostRange(address: string): ParsedRange | undefined {
  const parsed = parseAddress(address);
  if (parsed === undefined) return undefined;
  return parseRange(parsed.kind() === 'ipv6' ? `${address}/64` : address);
}

/**
 * Read a host name written by an operator.
 * @param text - the name, such as `lab.example.org`
 * @returns it in lowercase, or undefined when the text is not one
 */
export function parseHostName(text: string): string | undefined {
  const name = text.trim().toLowerCase().replace(/\.$/, '');
  if (name.length > 253) return undefined;
  const labels = name.split('.');
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return undefined;
  }
  // `192.0.2` and `300.1.2.3` are mistyped addresses, not names.
  return /^\d+$/.test(labels.at(-1) ?? '') ? undefined : name;
}
