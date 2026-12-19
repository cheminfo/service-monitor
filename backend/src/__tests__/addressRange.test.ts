import { expect, test } from 'vitest';

import {
  bySpecificity,
  hostRange,
  parseAddress,
  parseHostName,
  parseRange,
  rangeHolds,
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
  expect(parseRange('192.0.2')).toBeUndefined();
  expect(parseRange('3232235777')).toBeUndefined();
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

  const index = (address: string) => {
    const parsed = parseAddress(address) ?? fail(address);
    return ranges.findIndex((range) => rangeHolds(parsed, range));
  };

  expect(index('192.0.2.200')).toBe(0);
  expect(index('::ffff:192.0.2.5')).toBe(1);
  expect(index('192.7.0.1')).toBe(2);
  expect(index('2001:db8::42')).toBe(3);
  expect(index('203.0.113.1')).toBe(-1);
});

test('a host name is read in lowercase, a mistyped address is none', () => {
  expect(parseHostName(' Lab.Example.org. ')).toBe('lab.example.org');
  expect(parseHostName('localhost')).toBe('localhost');
  expect(parseHostName('xn--bcher-kva.example')).toBe('xn--bcher-kva.example');
  expect(parseHostName('192.0.2')).toBeUndefined();
  expect(parseHostName('300.1.2.3')).toBeUndefined();
  expect(parseHostName('https://example.org')).toBeUndefined();
  expect(parseHostName('a..b')).toBeUndefined();
  expect(parseHostName('')).toBeUndefined();
});

test('the address of a host name is itself, or its /64 in IPv6', () => {
  expect(hostRange('192.0.2.7')?.cidr).toBe('192.0.2.7/32');
  expect(hostRange('2001:db8:0:1::5')?.cidr).toBe('2001:db8:0:1::/64');
  expect(hostRange('nowhere')).toBeUndefined();
});

function fail(address: string): never {
  throw new Error(`${address} is no address`);
}
