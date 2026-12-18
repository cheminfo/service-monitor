import { expect, test } from 'vitest';

import { limitWords, statusIntent } from '../../access/accessWords.ts';
import {
  groupName,
  keysOf,
  meanDuration,
  periodBounds,
  slotLabels,
} from '../period.ts';
import { requestsSearch, searchOf } from '../requestSearch.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

test('a query writes the values set and leaves out the rest', () => {
  expect(searchOf({ from: 1000, to: undefined, route: '', rangeId: 4 })).toBe(
    'from=1000&rangeId=4',
  );
});

test('the requests query writes an empty source, which names the requests without one', () => {
  expect(requestsSearch({})).toBe('');
  expect(requestsSearch({ source: '', failed: 'server', before: 90 })).toBe(
    'failed=server&before=90&source=',
  );
  expect(requestsSearch({ address: '192.0.2.7', source: 'spinus' })).toBe(
    'address=192.0.2.7&source=spinus',
  );
});

test('a period ends now and lasts its span', () => {
  const now = Date.UTC(2026, 9, 21, 14);

  expect(periodBounds('day', now)).toStrictEqual({ from: now - DAY, to: now });
  expect(periodBounds('year', now)).toStrictEqual({
    from: now - 365 * DAY,
    to: now,
  });
});

test('a slot is named by its hour within a day, by its day and hour over several, by its UTC day by the day', () => {
  const thirteen = new Date(2026, 9, 21, 13).getTime();

  expect(slotLabels([thirteen, thirteen + HOUR], 'hour')).toStrictEqual([
    '13:00',
    '14:00',
  ]);
  expect(slotLabels([thirteen - DAY, thirteen], 'hour')).toStrictEqual([
    '20 Oct, 13:00',
    '21 Oct, 13:00',
  ]);
  expect(
    slotLabels([Date.UTC(2026, 9, 20), Date.UTC(2026, 9, 21)], 'day'),
  ).toStrictEqual(['20 Oct', '21 Oct']);
});

test('the requests without a source are called unnamed, and a group of none took no time', () => {
  expect(groupName('')).toBe('unnamed');
  expect(groupName('cache')).toBe('cache');
  expect(
    keysOf([
      {
        key: 'cache',
        counts: [],
        requests: 4,
        clientErrors: 0,
        serverErrors: 0,
        durationMs: 10,
      },
      {
        key: '',
        counts: [],
        requests: 0,
        clientErrors: 0,
        serverErrors: 0,
        durationMs: 0,
      },
    ]),
  ).toStrictEqual(['cache', '']);
  expect(meanDuration({ requests: 4, durationMs: 10 })).toBe(2.5);
  expect(meanDuration({ requests: 0, durationMs: 0 })).toBe(0);
});

test('a limit reads as requests over a window, per address or for the range', () => {
  expect(limitWords(null)).toBe('—');
  expect(
    limitWords({ requests: 100, windowMs: 3_600_000, scope: 'address' }),
  ).toBe('100 / 1 h per address');
  expect(limitWords({ requests: 20, windowMs: 60_000, scope: 'range' })).toBe(
    '20 / 1 min for the range',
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
