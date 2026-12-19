import { expect, test } from 'vitest';

import type { RouteRule } from '../../types.ts';
import {
  accessWords,
  refusalWords,
  statusIntent,
  usageWords,
  usedOf,
} from '../accessWords.ts';
import { routeNames } from '../routeNames.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

test('refusals and the use of limits read as words', () => {
  expect(refusalWords('unlisted')).toBe('Everyone refused');
  expect(refusalWords('tokenRefused')).toBe('Token refused');
  expect(refusalWords('other')).toBe('other');
  expect(accessWords('limited')).toBe('Over its limit');
  expect(accessWords('other')).toBe('other');
  expect(usageWords([])).toBe('—');
  expect(
    usageWords([
      { requests: 100, windowMs: HOUR, used: 12, endsAt: DAY },
      { requests: 1000, windowMs: DAY, used: 340, endsAt: DAY },
    ]),
  ).toBe('12 of 100 / 1 h, 340 of 1000 / 24 h');
});

test('a row shows its most used route; the row of the others leaves out the named ones', () => {
  const others: RouteRule = { route: null, policy: 'limit', limits: [] };
  const proton: RouteRule = { route: '/proton', policy: 'limit', limits: [] };
  const use = { requests: 10, windowMs: HOUR, endsAt: DAY };
  const rule = {
    routes: [others, proton],
    usage: [
      { ...use, route: '/proton', used: 9 },
      { ...use, route: '/carbon', used: 2 },
      { ...use, route: '/cosy', used: 4 },
    ],
  };

  expect(usedOf(rule, others, HOUR)).toBe(4);
  expect(usedOf(rule, proton, HOUR)).toBe(9);
  expect(usedOf(rule, proton, DAY)).toBe(0);
});

test('routes are named without the path they share', () => {
  const nameOf = routeNames(['/v1/predict/carbon', '/v1/predict/cosy']);

  expect(nameOf('/v1/predict/carbon')).toBe('carbon');
  expect(nameOf('/v1/other')).toBe('/v1/other');
  expect(routeNames(['/v1/predict/carbon'])('/v1/predict/carbon')).toBe(
    '/v1/predict/carbon',
  );
});

test('a server error is danger, a client error a warning, the rest plain', () => {
  expect([200, 304, 404, 429, 500, 502].map(statusIntent)).toStrictEqual([
    'none',
    'none',
    'warning',
    'warning',
    'danger',
    'danger',
  ]);
});
