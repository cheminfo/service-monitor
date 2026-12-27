import { expect, test } from 'vitest';

import {
  requestsByHour,
  seriesName,
  visitsByDay,
  visitsByMonth,
} from '../statisticsSeries.ts';

const JUNE = Date.UTC(2026, 5);

test('the slots without a visit are counted as none', () => {
  const months = visitsByMonth([period(JUNE, 5), period(Date.UTC(2026, 3), 2)]);

  expect(months.names[0]).toBe('Jul 2025');
  expect(months.groups).toStrictEqual([
    {
      key: 'visits',
      requests: 7,
      counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 5],
    },
  ]);

  const days = visitsByDay(JUNE, [period(Date.UTC(2026, 5, 2), 4)]);

  expect(days.slots).toHaveLength(30);
  expect(days.groups[0]?.counts.slice(0, 3)).toStrictEqual([0, 4, 0]);

  const hours = requestsByHour([{ key: '07', requests: 6 }]);

  expect(hours.groups[0]?.counts.indexOf(6)).toBe(7);
  expect(hours.groups[0]?.requests).toBe(6);
  expect([seriesName('visits'), seriesName('requests')]).toStrictEqual([
    'Visits',
    'Requests',
  ]);
});

function period(start: number, visits: number) {
  return { start, visits, visitors: 1, requests: 9 };
}
