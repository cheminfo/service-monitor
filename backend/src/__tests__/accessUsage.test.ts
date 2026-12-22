import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, onTestFinished, test } from 'vitest';

import { callerOf } from '../access/callerOf.ts';
import { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';

const NOW = 1_790_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LIMITS = [
  { requests: 2, windowMs: HOUR },
  { requests: 3, windowMs: DAY },
];

function daily(requests: number) {
  return [{ requests, windowMs: DAY }];
}

async function openTwice() {
  const directory = mkdtempSync(join(tmpdir(), 'access-usage-'));
  const path = join(directory, 'db.sqlite');
  const first = await MonitorStore.open(path);
  const second = await MonitorStore.open(path);
  onTestFinished(() => {
    first.close();
    second.close();
    rmSync(directory, { recursive: true });
  });
  return [first.access.usage, second.access.usage] as const;
}

test('every limit holds, and a refused request is not counted', async () => {
  const store = await openStore();
  const { usage } = store.access;
  const take = (now: number) =>
    usage.take([{ caller: 'address:a', limits: LIMITS }], now);

  expect(take(NOW)).toStrictEqual({
    allowed: true,
    limit: LIMITS[0],
    remaining: 1,
    endsAt: NOW + HOUR,
  });
  expect(take(NOW + 1)).toMatchObject({ allowed: true, remaining: 0 });
  expect(take(NOW + 2)).toStrictEqual({
    allowed: false,
    claim: { caller: 'address:a', limits: LIMITS },
    limit: LIMITS[0],
    endsAt: NOW + HOUR,
  });
  // The next hour: one is left of the day, the refused one not counted.
  expect(take(NOW + HOUR)).toStrictEqual({
    allowed: true,
    limit: LIMITS[1],
    remaining: 0,
    endsAt: NOW + DAY,
  });
  expect(take(NOW + HOUR + 1)).toStrictEqual({
    allowed: false,
    claim: { caller: 'address:a', limits: LIMITS },
    limit: LIMITS[1],
    endsAt: NOW + DAY,
  });
  expect(take(NOW + DAY)).toMatchObject({ allowed: true });
  expect(
    usage.take([{ caller: 'address:b', limits: LIMITS }], NOW),
  ).toMatchObject({
    remaining: 1,
  });
});

test('a limit raised keeps what was used of its window', async () => {
  const store = await openStore();
  const { usage } = store.access;
  usage.take([{ caller: 'rule:1', limits: daily(1) }], NOW);

  expect(
    usage.take([{ caller: 'rule:1', limits: daily(1) }], NOW),
  ).toMatchObject({
    allowed: false,
  });
  expect(
    usage.take([{ caller: 'rule:1', limits: daily(3) }], NOW),
  ).toMatchObject({
    allowed: true,
    remaining: 1,
  });
});

test('the usage outlives a restart, and two processes add up', async () => {
  const [first, second] = await openTwice();
  const limits = daily(5);
  first.take([{ caller: 'rule:1', limits }], NOW);
  first.take([{ caller: 'rule:1', limits }], NOW + 1);
  first.flush(NOW + 2);

  expect(second.take([{ caller: 'rule:1', limits }], NOW + 3)).toMatchObject({
    remaining: 2,
    endsAt: NOW + DAY,
  });

  first.take([{ caller: 'rule:1', limits }], NOW + 4);
  second.flush(NOW + 5);
  first.flush(NOW + 6);

  expect(first.read('rule:1', limits, NOW + 7)).toStrictEqual([
    { requests: 5, windowMs: DAY, used: 4, endsAt: NOW + DAY },
  ]);
  expect(second.take([{ caller: 'rule:1', limits }], NOW + 8)).toMatchObject({
    allowed: true,
  });

  // Once the window has ended, the next one starts from nothing.
  second.flush(NOW + 9);

  expect(first.read('rule:1', limits, NOW + DAY)).toStrictEqual([
    { requests: 5, windowMs: DAY, used: 0, endsAt: null },
  ]);

  expect(first.read('rule:1', limits, NOW + 10)).toMatchObject([{ used: 5 }]);

  first.prune(NOW + DAY);

  expect(first.read('rule:1', limits, NOW + 10)).toMatchObject([{ used: 0 }]);
});

test('a caller is a rule or an address, on a route', () => {
  const each = { id: 3, kind: 'addresses', limitScope: 'address' } as const;
  const together = { ...each, limitScope: 'rule' } as const;
  const token = { ...each, kind: 'token' } as const;
  const six = (address: string) => callerOf(each, address, null, null);

  expect(callerOf(each, '192.0.2.1', '/a', null)).toBe('address:192.0.2.1 /a');
  // Under another rule, an address keeps what it used.
  expect(callerOf({ ...each, id: 4 }, '192.0.2.1', '/a', null)).toBe(
    'address:192.0.2.1 /a',
  );
  expect(callerOf(together, '192.0.2.1', '/a', null)).toBe('rule:3 /a');
  expect(callerOf(token, '192.0.2.1', '/a', null)).toBe(
    'rule:3 address:192.0.2.1 /a',
  );
  // A part the rule names is counted alone.
  expect(callerOf(each, '192.0.2.1', '/a', 'full')).toBe(
    'address:192.0.2.1 /a full',
  );
  expect(six('2001:db8:0:1:ffff::7')).toBe(six('2001:db8:0:1::1'));
  expect(six('2001:db8:0:1::1')).not.toBe(six('2001:db8:0:2::1'));
});
