import { expect, test } from 'vitest';

import { parseRange } from '../addressRange.ts';
import { spanOf, withPrefix } from '../rangeSpan.ts';

test('a range of IPv4 is laid out bit by bit', () => {
  const { groups, ...span } = spanOfText('128.178.0.0/15');

  expect(span).toStrictEqual({
    first: '128.178.0.0',
    last: '128.179.255.255',
    freeBits: 17,
  });
  expect(drawn(groups)).toStrictEqual([
    ['128', '10000000'],
    ['178–179', '1011001x'],
    ['0–255', 'xxxxxxxx'],
    ['0–255', 'xxxxxxxx'],
  ]);
  expect(groups[1]?.cells.at(-1)).toStrictEqual({
    text: 'x',
    state: 'free',
    start: 15,
    end: 16,
  });
});

test('a single address has no free bit', () => {
  const { groups, ...span } = spanOfText('192.0.2.7');

  expect(span).toStrictEqual({
    first: '192.0.2.7',
    last: '192.0.2.7',
    freeBits: 0,
  });
  expect(drawn(groups)).toStrictEqual([
    ['192', '11000000'],
    ['0', '00000000'],
    ['2', '00000010'],
    ['7', '00000111'],
  ]);
});

test('a range of IPv6 is laid out digit by digit, a digit fixed in part', () => {
  const { groups, ...span } = spanOfText('2001:db8:1230::/46');

  expect(span).toStrictEqual({
    first: '2001:db8:1230::',
    last: '2001:db8:1233:ffff:ffff:ffff:ffff:ffff',
    freeBits: 82,
  });
  expect(drawn(groups).slice(0, 4)).toStrictEqual([
    ['2001', '2001'],
    ['db8', '0db8'],
    ['1230–1233', '123x'],
    ['0–ffff', 'xxxx'],
  ]);
  expect(groups[2]?.cells.at(-1)?.state).toBe('partial');
});

test('the prefix changes, and the address typed is kept', () => {
  expect(withPrefix('128.178.4.7/15', 16)).toBe('128.178.4.7/16');
  expect(withPrefix(' 192.0.2.7 ', 24)).toBe('192.0.2.7/24');
  expect(withPrefix('2001:DB8::/32', 48)).toBe('2001:db8::/48');
  expect(withPrefix('::ffff:192.0.2.7/120', 16)).toBe('192.0.2.7/16');
  expect(withPrefix('lab.example.org', 16)).toBe('lab.example.org');
});

function spanOfText(text: string) {
  const range = parseRange(text);
  if (range === undefined) throw new Error(`"${text}" is not a range`);
  return spanOf(range);
}

function drawn(groups: ReturnType<typeof spanOf>['groups']) {
  const lines: Array<[string, string]> = [];
  for (const { values, cells } of groups) {
    let text = '';
    for (const cell of cells) text += cell.text;
    lines.push([values, text]);
  }
  return lines;
}
