import { expect, test } from 'vitest';

import { parseAccessLine } from '../restore/parseAccessLine.ts';

test('a combined line is read, its time in any zone', () => {
  const line =
    '192.0.2.7 - - [24/Dec/2026:01:00:01 +0100] "GET /v1/hello?a=1 HTTP/1.1" 200 719 "https://example.org/a" "curl/7.61.1"';

  expect(parseAccessLine(line)).toStrictEqual({
    at: Date.UTC(2026, 11, 24, 0, 0, 1),
    address: '192.0.2.7',
    method: 'GET',
    url: '/v1/hello?a=1',
    status: 200,
    bytes: 719,
    referer: 'https://example.org/a',
    userAgent: 'curl/7.61.1',
  });
});

test('what Apache escapes is undone, and a dash is nothing', () => {
  const line = String.raw`2001:db8::1 - - [01/Jan/2026:00:00:00 +0000] "GET / HTTP/1.1" 304 - "-" "a \"b\" \\ \xc3\xa9"`;

  expect(parseAccessLine(line)).toMatchObject({
    address: '2001:db8::1',
    bytes: 0,
    referer: '',
    userAgent: String.raw`a "b" \ é`,
  });
});

test('a line that is not one is null', () => {
  expect(parseAccessLine('')).toBeNull();
  expect(parseAccessLine('hello')).toBeNull();
  expect(
    parseAccessLine(
      '192.0.2.7 - - [24/Abc/2026:01:00:01 +0000] "GET / HTTP/1.1" 200 1 "-" "-"',
    ),
  ).toBeNull();
  expect(
    parseAccessLine(
      '192.0.2.7 - - [24/Dec/2026:01:00:01 +0000] "-" 400 1 "-" "-"',
    ),
  ).toBeNull();
});
