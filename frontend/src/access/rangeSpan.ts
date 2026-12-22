import type { ParsedRange } from './addressRange.ts';
import { parseAddress } from './addressRange.ts';

/**
 * A step of an address: a bit of an IPv4 one, a hexadecimal digit of an IPv6
 * one.
 */
export interface RangeCell {
  /**
   * Its digit; `x` while the range leaves it free.
   */
  text: string;
  /**
   * Whether every address of the range has this digit, some of its bits only,
   * or none.
   */
  state: 'fixed' | 'partial' | 'free';
  /**
   * How many bits stand before it.
   */
  start: number;
  /**
   * How many bits there are up to its end.
   */
  end: number;
}

/**
 * A number of an address as it is written, between two dots or two colons.
 */
export interface RangeGroup {
  /**
   * What it may be: `128`, or `178–179`.
   */
  values: string;
  cells: RangeCell[];
}

/**
 * The addresses of a range.
 */
export interface RangeSpan {
  first: string;
  last: string;
  /**
   * The bits left free: the range holds 2 to this power of addresses.
   */
  freeBits: number;
  groups: RangeGroup[];
}

const SHAPES = {
  ipv4: { groupBits: 8, cellBits: 1, radix: 10 },
  ipv6: { groupBits: 16, cellBits: 4, radix: 16 },
} as const;

/**
 * Lay a range out: what is fixed in its addresses, and what is free.
 * @param range - the range, from `parseRange`
 * @returns its numbers in the order they are written, its first and its last address
 */
export function spanOf(range: ParsedRange): RangeSpan {
  const { kind, network, bits } = range;
  const { groupBits, cellBits, radix } = SHAPES[kind];
  const bytes = network.toByteArray();
  const groups: RangeGroup[] = [];
  const last: string[] = [];
  for (let start = 0; start < bytes.length * 8; start += groupBits) {
    let low = 0;
    for (let byte = start / 8; byte < (start + groupBits) / 8; byte++) {
      low = low * 256 + (bytes[byte] ?? 0);
    }
    const free = Math.min(Math.max(start + groupBits - bits, 0), groupBits);
    const high = low + 2 ** free - 1;
    const first = low.toString(radix);
    last.push(high.toString(radix));
    groups.push({
      values: free === 0 ? first : `${first}–${high.toString(radix)}`,
      cells: cellsOf(low, { start, groupBits, cellBits, bits }),
    });
  }
  const lastText = last.join(kind === 'ipv4' ? '.' : ':');
  return {
    first: network.toString(),
    last: parseAddress(lastText)?.toString() ?? lastText,
    freeBits: bytes.length * 8 - bits,
    groups,
  };
}

/**
 * Give a range another prefix. The address stays as it was typed, so no digit
 * is lost when the prefix comes back.
 * @param text - the range, or a single address
 * @param bits - the bits to fix
 * @returns the range; the text itself when it holds no address
 */
export function withPrefix(text: string, bits: number): string {
  const [address = ''] = text.trim().split('/');
  const parsed = parseAddress(address);
  return parsed === undefined ? text : `${parsed.toString()}/${bits}`;
}

function cellsOf(
  value: number,
  at: { start: number; groupBits: number; cellBits: number; bits: number },
): RangeCell[] {
  const cells: RangeCell[] = [];
  for (let from = 0; from < at.groupBits; from += at.cellBits) {
    const start = at.start + from;
    const end = start + at.cellBits;
    const digit = (value >> (at.groupBits - from - at.cellBits)) & 15;
    const state =
      end <= at.bits ? 'fixed' : start >= at.bits ? 'free' : 'partial';
    cells.push({
      text:
        state === 'fixed'
          ? (at.cellBits === 1 ? digit & 1 : digit).toString(16)
          : 'x',
      state,
      start,
      end,
    });
  }
  return cells;
}
