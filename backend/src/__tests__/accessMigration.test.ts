import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, onTestFinished, test } from 'vitest';

const MIGRATIONS = join(import.meta.dirname, '../store/migrations');
const HOUR = 3_600_000;

function run(database: DatabaseSync, name: string) {
  database.exec(readFileSync(join(MIGRATIONS, name), 'utf8'));
}

function open() {
  const database = new DatabaseSync(':memory:');
  onTestFinished(() => database.close());
  for (const version of ['001', '002', '003']) {
    run(database, `${version}.do.sql`);
  }
  const all = (sql: string) => {
    const rows: unknown[] = [];
    for (const row of database.prepare(sql).all()) rows.push({ ...row });
    return rows;
  };
  return { database, all };
}

test('the ranges and the settings become rules, and back', () => {
  const { database, all } = open();
  database.exec(`
    INSERT INTO access_ranges (id, cidr, label, policy, limitRequests,
      limitWindowMs, limitScope, note, createdAt, updatedAt, changedBy)
    VALUES
      (4, '192.0.2.0/24', 'Lab', 'limit', 5, 60000, 'range', 'n', 1, 2, 'a'),
      (7, '198.51.100.0/24', 'Bot', 'block', NULL, NULL, NULL, '', 1, 2, NULL);
    UPDATE access_settings SET mode = 'listed', defaultLimitRequests = 30,
      defaultLimitWindowMs = 60000;
    INSERT INTO requests (at, durationMs, method, route, path, status, address,
      access, source, rangeId)
    VALUES
      (${HOUR + 1}, 1, 'GET', '/a', '/a', 403, '198.51.100.1', 'blocked', '',
        NULL),
      (${HOUR + 2}, 1, 'GET', '/a', '/a', 429, '192.0.2.1', 'limited', '', 4),
      (${HOUR + 3}, 1, 'GET', '/a', '/a', 200, '192.0.2.1', 'allowed', '', 4);
  `);
  const ranges = `SELECT id, cidr, policy, limitRequests, limitWindowMs,
    limitScope, changedBy FROM access_ranges ORDER BY id`;
  const before = all(ranges);

  run(database, '004.do.sql');

  const rules = `SELECT id, kind, label, addresses, routes, limitScope
    FROM access_rules ORDER BY id`;

  expect(all(rules)).toStrictEqual([
    {
      id: 4,
      kind: 'addresses',
      label: 'Lab',
      addresses: '["192.0.2.0/24"]',
      routes:
        '[{"route":null,"policy":"limit","limits":[{"requests":5,"windowMs":60000}]}]',
      limitScope: 'rule',
    },
    {
      id: 7,
      kind: 'addresses',
      label: 'Bot',
      addresses: '["198.51.100.0/24"]',
      routes: '[{"route":null,"policy":"block","limits":[]}]',
      limitScope: 'address',
    },
    {
      id: 8,
      kind: 'everyone',
      label: 'Everyone',
      addresses: '[]',
      routes: '[{"route":null,"policy":"block","limits":[]}]',
      limitScope: 'address',
    },
  ]);
  expect(
    all(
      'SELECT ruleId, access, requests FROM request_rule_days ORDER BY access',
    ),
  ).toStrictEqual([
    { ruleId: 4, access: 'allowed', requests: 1 },
    { ruleId: 4, access: 'limited', requests: 1 },
  ]);
  expect(
    all('SELECT hour, address, refusal, requests FROM request_refusals'),
  ).toStrictEqual([
    { hour: HOUR, address: '192.0.2.1', refusal: 'limit', requests: 1 },
    { hour: HOUR, address: '198.51.100.1', refusal: 'blocked', requests: 1 },
  ]);

  run(database, '004.undo.sql');

  expect(all(ranges)).toStrictEqual(before);
  // The limit nobody was held to, everyone being refused, is not kept.
  expect(
    all(`SELECT mode, defaultLimitRequests, defaultLimitWindowMs
      FROM access_settings`),
  ).toStrictEqual([
    { mode: 'listed', defaultLimitRequests: null, defaultLimitWindowMs: null },
  ]);
  expect(all('SELECT count(*) AS requests FROM requests')).toStrictEqual([
    { requests: 3 },
  ]);

  run(database, '004.do.sql');

  expect(all(rules)).toHaveLength(3);
});

test('the default limit becomes the limit of everyone, and back', () => {
  const { database, all } = open();
  const settings = `SELECT mode, defaultLimitRequests, defaultLimitWindowMs
    FROM access_settings`;

  expect(all(settings)).toStrictEqual([
    { mode: 'open', defaultLimitRequests: null, defaultLimitWindowMs: null },
  ]);

  database.exec(`UPDATE access_settings SET defaultLimitRequests = 30,
    defaultLimitWindowMs = 60000`);
  run(database, '004.do.sql');

  expect(all('SELECT kind, routes FROM access_rules')).toStrictEqual([
    {
      kind: 'everyone',
      routes:
        '[{"route":null,"policy":"limit","limits":[{"requests":30,"windowMs":60000}]}]',
    },
  ]);

  run(database, '004.undo.sql');

  expect(all(settings)).toStrictEqual([
    { mode: 'open', defaultLimitRequests: 30, defaultLimitWindowMs: 60_000 },
  ]);
});
