import { expect, test } from 'vitest';

import { draftOfLimits, limitsOfDraft, windowsOf } from '../limitDraft.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test('limits are read into their fields and back, the shortest window first', () => {
  const limits = [
    { requests: 100, windowMs: HOUR },
    { requests: 1000, windowMs: DAY },
  ];
  const draft = draftOfLimits(limits);

  expect(draft).toStrictEqual({ [HOUR]: '100', [DAY]: '1000' });
  expect(limitsOfDraft({ ...draft, [5 * MINUTE]: ' 5 ' })).toStrictEqual([
    { requests: 5, windowMs: 5 * MINUTE },
    ...limits,
  ]);
  expect(limitsOfDraft({ [HOUR]: '', [DAY]: '  ' })).toStrictEqual([]);
});

test('a window the form does not offer is shown in its place', () => {
  expect(windowsOf([])).toStrictEqual([
    MINUTE,
    5 * MINUTE,
    15 * MINUTE,
    HOUR,
    6 * HOUR,
    DAY,
    7 * DAY,
    30 * DAY,
  ]);
  expect(
    windowsOf([
      { routes: [{ limits: [{ requests: 9, windowMs: 10 * MINUTE }] }] },
    ]),
  ).toStrictEqual([
    MINUTE,
    5 * MINUTE,
    10 * MINUTE,
    15 * MINUTE,
    HOUR,
    6 * HOUR,
    DAY,
    7 * DAY,
    30 * DAY,
  ]);
});

test('a field that is not a whole number above 0 is named', () => {
  expect(limitsOfDraft({ [HOUR]: 'many' })).toBe(
    '"many" in 1 h is not a number of requests.',
  );
  expect(limitsOfDraft({ [DAY]: '0' })).toBe(
    '"0" in 24 h is not a number of requests.',
  );
  expect(limitsOfDraft({ [7 * DAY]: '1.5' })).toBe(
    '"1.5" in 7 days is not a number of requests.',
  );
});
