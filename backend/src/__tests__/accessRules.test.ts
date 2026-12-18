import { expect, test } from 'vitest';

import type { CheckedRange } from '../access/accessInput.ts';
import { checkRange, checkSettings } from '../access/accessInput.ts';
import type { AccessRangeInput } from '../types.ts';

import { openStore } from './fixtures.ts';

const NOW = 1_790_000_000_000;

function checked(input: AccessRangeInput): CheckedRange {
  const result = checkRange(input);
  if (typeof result === 'string') throw new Error(result);
  return result;
}

test('a range is checked before it is written', () => {
  expect(checkRange({ cidr: 'nowhere', label: 'Lab', policy: 'allow' })).toBe(
    '"nowhere" is not an address nor a range such as 192.0.2.0/24.',
  );
  expect(
    checkRange({ cidr: '192.0.2.0/24', label: ' ', policy: 'allow' }),
  ).toBe('A range needs a label saying whose it is.');
  expect(
    checkRange({ cidr: '192.0.2.0/24', label: 'Lab', policy: 'limit' }),
  ).toBe('A limited range needs its number of requests and its window.');
  expect(
    checkRange({
      cidr: '192.0.2.0/24',
      label: 'Lab',
      policy: 'limit',
      limit: { requests: 10, windowMs: 500, scope: 'range' },
    }),
  ).toBe('A limit window lasts from one second to one day.');
  expect(
    checkSettings({
      mode: 'open',
      defaultLimit: { requests: 0, windowMs: 60_000, scope: 'range' },
    }),
  ).toBe('A limit counts at least one request.');
  expect(
    checkSettings({
      mode: 'open',
      defaultLimit: { requests: 60, windowMs: 60_000, scope: 'range' },
    }),
  ).toStrictEqual({
    mode: 'open',
    defaultLimit: { requests: 60, windowMs: 60_000, scope: 'address' },
  });
});

test('ranges are added, changed and removed, one rule per range', async () => {
  const store = await openStore();
  const added = store.access.write(
    checked({
      cidr: '192.0.2.7/24',
      label: ' Lab ',
      policy: 'limit',
      limit: { requests: 5, windowMs: 60_000, scope: 'range' },
    }),
    'alice',
    NOW,
  );

  expect(added).toStrictEqual({
    id: 1,
    cidr: '192.0.2.0/24',
    label: 'Lab',
    policy: 'limit',
    limit: { requests: 5, windowMs: 60_000, scope: 'range' },
    note: '',
    expiresAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    changedBy: 'alice',
  });
  expect(
    store.access.write(
      checked({ cidr: '192.0.2.0/24', label: 'Twice', policy: 'block' }),
      null,
      NOW,
    ),
  ).toBe('192.0.2.0/24 already has a rule: change that one.');

  const changed = store.access.write(
    checked({ cidr: '192.0.2.0/24', label: 'Lab', policy: 'block' }),
    'bob',
    NOW + 1,
    1,
  );

  expect(changed).toMatchObject({
    id: 1,
    policy: 'block',
    limit: null,
    createdAt: NOW,
    updatedAt: NOW + 1,
    changedBy: 'bob',
  });
  expect(
    store.access.write(
      checked({ cidr: '198.51.100.0/24', label: 'Gone', policy: 'block' }),
      null,
      NOW,
      9,
    ),
  ).toBeUndefined();
  expect(store.access.remove(1)).toBe(true);
  expect(store.access.remove(1)).toBe(false);
  expect(store.access.list()).toStrictEqual([]);
});

test('the most specific range that has not expired decides', async () => {
  const store = await openStore();
  store.access.write(
    checked({ cidr: '192.0.2.0/24', label: 'Campus', policy: 'allow' }),
    null,
    NOW,
  );
  store.access.write(
    checked({
      cidr: '192.0.2.128/25',
      label: 'Library',
      policy: 'limit',
      limit: { requests: 100, windowMs: 3_600_000, scope: 'address' },
    }),
    null,
    NOW,
  );
  store.access.write(
    checked({
      cidr: '192.0.2.200',
      label: 'Scanner',
      policy: 'block',
      expiresAt: NOW + 1000,
    }),
    null,
    NOW,
  );
  const verdict = (address: string, now = NOW) => {
    const { verdict: said, reason, range } = store.access.decide(address, now);
    return { said, reason, rangeId: range?.id ?? null };
  };

  expect(verdict('192.0.2.200')).toStrictEqual({
    said: 'block',
    reason: '192.0.2.200/32 (Scanner) is blocked.',
    rangeId: 3,
  });
  expect(verdict('::ffff:192.0.2.200', NOW + 1000)).toStrictEqual({
    said: 'limit',
    reason:
      '192.0.2.128/25 (Library) is held to 100 requests every hour, per address.',
    rangeId: 2,
  });
  expect(verdict('192.0.2.5')).toStrictEqual({
    said: 'allow',
    reason: '192.0.2.0/24 (Campus) is served without limit.',
    rangeId: 1,
  });
  expect(verdict('203.0.113.9')).toStrictEqual({
    said: 'allow',
    reason: 'No range names this address, and every address is served.',
    rangeId: null,
  });

  store.access.writeSettings(
    {
      mode: 'open',
      defaultLimit: { requests: 30, windowMs: 60_000, scope: 'address' },
    },
    'alice',
    NOW,
  );

  expect(verdict('203.0.113.9').reason).toBe(
    'No range names this address, so it is held to the default 30 requests every minute, per address.',
  );

  store.access.writeSettings({ mode: 'listed', defaultLimit: null }, null, NOW);

  expect(verdict('203.0.113.9')).toStrictEqual({
    said: 'block',
    reason: 'No range lists this address, and only listed ranges are served.',
    rangeId: null,
  });
  expect(store.access.settings()).toStrictEqual({
    mode: 'listed',
    defaultLimit: null,
    updatedAt: NOW,
    changedBy: null,
  });
});
