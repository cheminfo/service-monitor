import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, onTestFinished, test } from 'vitest';

const MIGRATIONS = join(import.meta.dirname, '../store/migrations');
const LIMITS = [{ requests: 5, windowMs: 60_000 }];

test('a token becomes one of the rule with its addresses, opening its line, and back', () => {
  const { database, run, all } = open();
  const everyone = [
    { route: null, part: null, policy: 'limit', limits: LIMITS },
    { route: '/items', part: 'full', policy: 'block', limits: [] },
  ];
  database
    .prepare("UPDATE access_rules SET routes = ? WHERE kind = 'everyone'")
    .run(JSON.stringify(everyone));
  const insert = database.prepare(`INSERT INTO access_rules
    (id, kind, label, addresses, routes, limitScope, hash, hint, note,
      expiresAt, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, 1)`);
  const lab = '["192.0.2.0/24"]';
  const line = (route: string | null, part: string | null, policy: string) =>
    ({ route, part, policy, limits: [] }) as const;
  const rows = [
    [2, 'addresses', 'Lab', lab, [line(null, null, 'allow')], 'address'],
    [3, 'token', 'Of lab', lab, [line(null, null, 'allow')], 'rule', 'h3'],
    [4, 'token', 'Anywhere', '[]', [line('/items', 'full', 'allow')], 'rule'],
    [5, 'token', 'Quick', '[]', [line('/items', 'quick', 'allow')], 'rule'],
    [6, 'token', 'Orphan', '["198.51.100.1"]', [line(null, null, 'allow')]],
  ] as const;
  for (const [id, kind, label, addresses, routes, scope = 'rule'] of rows) {
    const hash = kind === 'token' ? `h${id}` : null;
    const hint = hash && 'abcd';
    const expiresAt = id === 3 ? 99 : null;
    const values = [id, kind, label, addresses, JSON.stringify(routes), scope];
    insert.run(...values, hash, hint, expiresAt);
  }
  database.exec(`INSERT INTO access_routes (route, part, needsToken)
    VALUES ('/items', '', 0), ('/items', 'full', 1), ('/items', 'quick', 0)`);
  const columns = all('PRAGMA table_info(access_rules)');
  const before = all('SELECT * FROM access_rules WHERE id <= 2');

  run('007.do.sql');

  const tokens = `SELECT id, label, parentId, route, part, addresses, routes,
      hash, expiresAt, disabled
    FROM access_rules WHERE kind = 'token' ORDER BY id`;

  // "Quick" opened no part needing a token, and "Orphan" had no rule.
  expect(all(tokens)).toStrictEqual([
    {
      id: 3,
      label: 'Of lab',
      parentId: 2,
      route: '/items',
      part: 'full',
      addresses: '[]',
      routes: '[]',
      hash: 'h3',
      expiresAt: 99,
      disabled: 0,
    },
    {
      id: 4,
      label: 'Anywhere',
      parentId: 1,
      route: '/items',
      part: 'full',
      addresses: '[]',
      routes: '[]',
      hash: 'h4',
      expiresAt: null,
      disabled: 0,
    },
  ]);
  expect(
    all("SELECT seq FROM sqlite_sequence WHERE name = 'access_rules'"),
  ).toStrictEqual([{ seq: 6 }]);

  run('007.undo.sql');

  expect(all('PRAGMA table_info(access_rules)')).toStrictEqual(columns);
  expect(all('SELECT * FROM access_rules WHERE id <= 2')).toStrictEqual(before);
  expect(
    all(`SELECT id, addresses, routes, limitScope FROM access_rules
      WHERE kind = 'token' ORDER BY id`),
  ).toStrictEqual([
    {
      id: 3,
      addresses: lab,
      routes: JSON.stringify([line('/items', 'full', 'allow')]),
      limitScope: 'address',
    },
    {
      id: 4,
      addresses: '[]',
      routes: JSON.stringify([
        { route: '/items', part: 'full', policy: 'limit', limits: LIMITS },
      ]),
      limitScope: 'address',
    },
  ]);

  run('007.do.sql');
  database.exec('DELETE FROM access_rules WHERE id = 2');

  // The tokens go with their rule.
  expect(all(tokens).map(({ id }) => id)).toStrictEqual([4]);
  expect(() =>
    database.exec(
      "UPDATE access_rules SET disabled = 1 WHERE kind = 'everyone'",
    ),
  ).toThrow('CHECK constraint failed');
});

function open() {
  const database = new DatabaseSync(':memory:');
  onTestFinished(() => database.close());
  const run = (name: string) => {
    database.exec(readFileSync(join(MIGRATIONS, name), 'utf8'));
  };
  for (const version of ['001', '002', '003', '004', '005', '006']) {
    run(`${version}.do.sql`);
  }
  const all = (sql: string) => {
    const rows: Array<Record<string, unknown>> = [];
    for (const row of database.prepare(sql).all()) rows.push({ ...row });
    return rows;
  };
  return { database, run, all };
}
