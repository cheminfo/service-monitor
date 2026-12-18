import { expect, test } from 'vitest';

import {
  bySpecificity,
  mostSpecificRange,
  parseAddress,
  parseRange,
} from '../access/addressRange.ts';

test('a range is kept as its network address and its prefix', () => {
  expect(parseRange('192.0.2.7/24')?.cidr).toBe('192.0.2.0/24');
  expect(parseRange(' 198.51.100.4 ')?.cidr).toBe('198.51.100.4/32');
  expect(parseRange('2001:db8:1:2::5/32')?.cidr).toBe('2001:db8::/32');
  expect(parseRange('2001:db8::1')?.cidr).toBe('2001:db8::1/128');
  expect(parseRange('::ffff:192.0.2.9/120')?.cidr).toBe('192.0.2.0/24');
});

test('a text that is no range is refused', () => {
  expect(parseRange('example.org')).toBeUndefined();
  expect(parseRange('192.0.2.0/33')).toBeUndefined();
  expect(parseRange('192.0.2.0/abc')).toBeUndefined();
  expect(parseRange('2001:db8::/129')).toBeUndefined();
  expect(parseRange('')).toBeUndefined();
});

test('an address falls in its most specific range, of its own kind', () => {
  const ranges = [
    parseRange('192.0.0.0/8'),
    parseRange('2001:db8::/32'),
    parseRange('192.0.2.0/24'),
    parseRange('192.0.2.128/25'),
  ]
    .filter((range) => range !== undefined)
    .toSorted(bySpecificity);

  expect(ranges.map((range) => range.cidr)).toStrictEqual([
    '192.0.2.128/25',
    '192.0.2.0/24',
    '192.0.0.0/8',
    '2001:db8::/32',
  ]);

  const index = (address: string) =>
    mostSpecificRange(parseAddress(address) ?? fail(address), ranges);

  expect(index('192.0.2.200')).toBe(0);
  expect(index('::ffff:192.0.2.5')).toBe(1);
  expect(index('192.7.0.1')).toBe(2);
  expect(index('2001:db8::42')).toBe(3);
  expect(index('203.0.113.1')).toBe(-1);
});

function fail(address: string): never {
  throw new Error(`${address} is no address`);
}
