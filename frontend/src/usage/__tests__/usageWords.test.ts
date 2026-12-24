import { expect, test } from 'vitest';

import type { UsageCounts, UsageGroup } from '../../types.ts';
import { OTHER_KEY } from '../../usageTypes.ts';
import { sortGroups } from '../sortGroups.ts';
import {
  dayName,
  daySeries,
  hourSeries,
  keyName,
  monthId,
  monthName,
  monthSeries,
} from '../usageWords.ts';

const DECEMBER = Date.UTC(2026, 11);
const COUNTS: UsageCounts = {
  requests: 5,
  refused: 2,
  clientErrors: 2,
  serverErrors: 0,
  timed: 0,
  durationMs: 0,
  bytes: 0,
  lastAt: DECEMBER,
};

test('a month, a day and a value have their names', () => {
  expect(monthName(DECEMBER)).toBe('December 2026');
  expect(monthId(DECEMBER)).toBe('2026-12');
  expect(dayName(Date.UTC(2026, 11, 24))).toBe('Thu 24 Dec');
  expect(keyName('', 'direct')).toBe('direct');
  expect(keyName(OTHER_KEY, 'direct')).toBe('All the others');
  expect(keyName('/hello', 'direct')).toBe('/hello');
});

test('the chart has twelve months, the empty ones included', () => {
  const { slots, groups } = monthSeries([
    { ...COUNTS, start: DECEMBER, addresses: 1, visits: 1 },
  ]);

  expect(slots).toHaveLength(12);
  expect(slots[0]).toBe(Date.UTC(2026, 0));
  expect(slots.at(-1)).toBe(DECEMBER);
  expect(groups[0]?.counts).toStrictEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3]);
  expect(groups[1]?.requests).toBe(2);
});

test('a month has all its days, and a day its hours', () => {
  const february = Date.UTC(2024, 1);
  const days = daySeries(february, [
    { ...COUNTS, start: Date.UTC(2024, 1, 29), addresses: 1, visits: 1 },
  ]);

  expect(days.slots).toHaveLength(29);
  expect(days.groups[0]?.counts.at(-1)).toBe(3);

  const hours = hourSeries([{ ...COUNTS, key: '07' }]);

  expect(hours.names[7]).toBe('07:00');
  expect(hours.groups[0]?.counts[7]).toBe(3);
  expect(hours.slots).toHaveLength(24);
});

test('addresses are ordered by number, and the others stay last', () => {
  const groups: UsageGroup[] = [
    { ...COUNTS, key: OTHER_KEY, requests: 90 },
    { ...COUNTS, key: '192.0.2.10', requests: 7 },
    { ...COUNTS, key: '192.0.2.9', requests: 5 },
  ];
  const keys = (column: string, isReversed: boolean) =>
    sortGroups(groups, column, isReversed).map(({ key }) => key);

  expect(keys('key', false)).toStrictEqual([
    '192.0.2.9',
    '192.0.2.10',
    OTHER_KEY,
  ]);
  expect(keys('key', true)).toStrictEqual([
    '192.0.2.10',
    '192.0.2.9',
    OTHER_KEY,
  ]);
  expect(keys('Requests', false)).toStrictEqual([
    '192.0.2.10',
    '192.0.2.9',
    OTHER_KEY,
  ]);
});
