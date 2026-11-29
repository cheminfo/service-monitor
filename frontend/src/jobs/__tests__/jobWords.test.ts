import { expect, test } from 'vitest';

import { scheduleWords, spellInterval } from '../jobWords.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

test('a schedule is said in words, with whether the job runs at start', () => {
  expect(scheduleWords({ schedule: null, atStart: false })).toBe('On request');
  expect(scheduleWords({ schedule: null, atStart: true })).toBe('At start');
  expect(
    scheduleWords({ schedule: { everyMs: 24 * HOUR }, atStart: false }),
  ).toBe('Every 24 h');
  expect(
    scheduleWords({ schedule: { everyMs: 15 * MINUTE }, atStart: true }),
  ).toBe('At start, then every 15 min');
  expect(
    scheduleWords({ schedule: { dailyAt: '03:00' }, atStart: false }),
  ).toBe('Daily at 03:00 UTC');
});

test('a job its process starts by a rule of its own, with no schedule, runs when needed', () => {
  expect(
    scheduleWords({ schedule: null, atStart: false, startable: false }),
  ).toBe('When needed');
  expect(
    scheduleWords({
      schedule: null,
      atStart: false,
      nextAt: 1_790_000_000_000,
    }),
  ).toBe('When needed');
  expect(
    scheduleWords({
      schedule: null,
      atStart: false,
      startable: true,
      nextAt: null,
    }),
  ).toBe('On request');
  expect(
    scheduleWords({ schedule: null, atStart: true, startable: false }),
  ).toBe('At start');
});

test('an interval is said in the largest unit it is a whole number of', () => {
  expect(spellInterval(7 * 24 * HOUR)).toBe('7 days');
  expect(spellInterval(24 * HOUR)).toBe('24 h');
  expect(spellInterval(90 * MINUTE)).toBe('90 min');
  expect(spellInterval(HOUR + 1000)).toBe('1 h');
  expect(spellInterval(45_000)).toBe('45 s');
});
