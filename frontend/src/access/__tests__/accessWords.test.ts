import { expect, test } from 'vitest';

import type { RouteRule } from '../../types.ts';
import {
  accessWords,
  refusalWords,
  resolvedOf,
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
  expect(refusalWords('tokenNeeded')).toBe('Token needed');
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
  const limited = {
    part: null,
    policy: 'limit',
    limits: [],
    needsToken: null,
  } as const;
  const others: RouteRule = { ...limited, route: null, limits: [] };
  const proton: RouteRule = { ...limited, route: '/proton', limits: [] };
  const full: RouteRule = { ...proton, part: 'full' };
  const use = { requests: 10, windowMs: HOUR, endsAt: DAY };
  const rule = {
    routes: [others, proton, full],
    usage: [
      { ...use, route: '/proton', part: null, used: 9 },
      { ...use, route: '/proton', part: 'full', used: 10 },
      { ...use, route: '/carbon', part: null, used: 2 },
      { ...use, route: '/cosy', part: null, used: 4 },
    ],
  };

  expect(usedOf(rule, others, HOUR)).toBe(4);
  expect(usedOf(rule, proton, HOUR)).toBe(9);
  expect(usedOf(rule, full, HOUR)).toBe(10);
  expect(usedOf(rule, proton, DAY)).toBe(0);
});

test('a line takes its policy and its token from the lines above it when it says nothing', () => {
  const every: RouteRule = {
    route: null,
    part: null,
    policy: 'allow',
    limits: [],
    needsToken: false,
  };
  const carbon: RouteRule = {
    ...every,
    route: '/carbon',
    policy: 'block',
    needsToken: true,
  };
  const nn: RouteRule = {
    ...carbon,
    part: 'nn',
    policy: null,
    needsToken: null,
  };
  const rule = { routes: [every, carbon, nn] };

  expect(resolvedOf(rule, { route: '/carbon', part: 'nn' })).toStrictEqual({
    said: carbon,
    needsToken: true,
  });
  expect(resolvedOf(rule, { route: '/carbon', part: 'hose' })).toStrictEqual({
    said: carbon,
    needsToken: true,
  });
  expect(resolvedOf(rule, { route: '/proton', part: null })).toStrictEqual({
    said: every,
    needsToken: false,
  });
  expect(
    resolvedOf({ routes: [nn] }, { route: '/carbon', part: 'nn' }),
  ).toStrictEqual({ said: undefined, needsToken: false });
});

test('routes are named without the path they share', () => {
  const nameOf = routeNames(['/v1/predict/carbon', '/v1/predict/cosy']);

  expect(nameOf('/v1/predict/carbon')).toBe('carbon');
  expect(nameOf('/v1/other')).toBe('/v1/other');
  expect(
    routeNames(['/v1/predict/carbon', '/v1/predict/carbon'])(
      '/v1/predict/carbon',
    ),
  ).toBe('/v1/predict/carbon');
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
