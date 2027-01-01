import { expect, test } from 'vitest';

import type { RequestAddress, RowsQuery } from '../requestTypes.ts';
import { busiestColumns } from '../requests/addressColumns.ts';
import { pickRows } from '../requests/pickRows.ts';

const ROWS: RequestAddress[] = [
  row('47.82.3.29', 900, null),
  row('192.0.2.10', 300, 3),
  row('192.0.2.9', 300, 3),
  row('2001:db8::1', 20, null),
  row('47.79.7.137', 5, 8),
];

test('a word finds the start of an address or of a rule, a field what it names', () => {
  expect(found({ q: '47.82' })).toStrictEqual(['47.82.3.29']);
  expect(found({ q: 'lab' })).toStrictEqual(['192.0.2.10', '192.0.2.9']);
  expect(found({ q: 'rule:~partner' })).toStrictEqual(['47.79.7.137']);
  expect(found({ q: 'everyone requests:>100' })).toStrictEqual(['47.82.3.29']);
  expect(found({ q: 'refused:900' })).toStrictEqual(['47.82.3.29']);
  expect(found({ q: '5xx:>0' })).toStrictEqual([]);
  expect(found({ q: 'nowhere' })).toStrictEqual([]);
});

test('an IPv6 address is searched by its start, its colons naming no field', () => {
  expect(found({ q: '2001:db8' })).toStrictEqual(['2001:db8::1']);
  expect(found({ q: 'address:2001:db8::1' })).toStrictEqual(['2001:db8::1']);
  expect(found({ q: '::1' })).toStrictEqual([]);
});

test('addresses are ordered by their number, and equal rows keep their order', () => {
  expect(found({ sort: 'address', order: 'asc' })).toStrictEqual([
    '47.79.7.137',
    '47.82.3.29',
    '192.0.2.9',
    '192.0.2.10',
    '2001:db8::1',
  ]);
  expect(found({ sort: 'requests' }).slice(1, 3)).toStrictEqual([
    '192.0.2.10',
    '192.0.2.9',
  ]);
});

test('a page tells how many match, and one past the end is the last', () => {
  const page = pick({ sort: 'requests', limit: 2, offset: 2 });

  expect([page.rows.length, page.total, page.offset]).toStrictEqual([2, 5, 2]);

  const past = pick({ sort: 'requests', limit: 2, offset: 40 });

  expect([past.rows[0]?.address, past.total, past.offset]).toStrictEqual([
    '47.79.7.137',
    5,
    4,
  ]);
  expect(pick({ q: 'nowhere', offset: 40 })).toStrictEqual({
    rows: [],
    total: 0,
    offset: 0,
  });
});

test('a field or a column that is not one is the reader’s mistake', () => {
  expect(() => pick({ q: 'colour:red' })).toThrow(
    expect.objectContaining({
      statusCode: 400,
      message: 'Field colour does not exist in the schema',
    }),
  );
  expect(() => pick({ sort: 'colour' })).toThrow(
    'There is no column colour to sort by.',
  );
});

function pick(query: RowsQuery) {
  const names = new Map([
    [3, 'Lab'],
    [8, 'Old partner'],
  ]);
  return pickRows(ROWS, query, busiestColumns(names));
}

function found(query: RowsQuery): string[] {
  const addresses: string[] = [];
  for (const { address } of pick(query).rows) addresses.push(address);
  return addresses;
}

function row(
  address: string,
  requests: number,
  ruleId: number | null,
): RequestAddress {
  return {
    address,
    ruleId,
    requests,
    blocked: requests,
    limited: 0,
    clientErrors: 0,
    serverErrors: 0,
    durationMs: 0,
    lastAt: 0,
  };
}
