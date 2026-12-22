import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, onTestFinished, test } from 'vitest';

const MIGRATIONS = join(import.meta.dirname, '../store/migrations');
const FEW = '[{"requests":5,"windowMs":60000}]';

const ROUTES = `INSERT INTO access_routes (route, part, needsToken) VALUES
  ('/items', '', 0), ('/items', 'full', 1), ('/items', 'quick', 0),
  ('/users', '', 0)`;

test('what a rule opened by a line for every route gets a line for each', () => {
  const { database, migrate, linesOf } = open();
  database.exec(ROUTES);
  write(database, 1, ['* limit', '/items full block']);
  write(database, 2, ['* allow', '/users block', '/items quick limit']);
  write(database, 3, ['* block', '/items allow']);
  migrate();

  expect(linesOf(1)).toStrictEqual([
    '* block',
    '/items limit',
    '/items full block',
    '/users limit',
  ]);
  expect(linesOf(2)).toStrictEqual([
    '* block',
    '/items allow',
    '/items quick limit',
    '/users block',
  ]);
  expect(linesOf(3)).toStrictEqual(['* block', '/items allow']);
});

test('what a rule left to the one of everyone, it says itself', () => {
  const { database, migrate, linesOf } = open();
  database.exec(ROUTES);
  write(database, 1, ['* limit', '/items full allow', '/items quick block']);
  write(database, 2, ['/users allow']);
  write(database, 3, ['/items allow']);
  write(database, 4, ['/items full block']);
  write(database, 5, ['* block']);
  migrate();

  expect(linesOf(2)).toStrictEqual([
    '* block',
    '/items limit',
    '/items full allow',
    '/items quick block',
    '/users allow',
  ]);
  expect(linesOf(3)).toStrictEqual([
    '* block',
    '/items allow',
    '/items full allow',
    '/users limit',
  ]);
  expect(linesOf(4)).toStrictEqual([
    '* block',
    '/items limit',
    '/items full block',
    '/items quick block',
    '/users limit',
  ]);
  // A rule that refuses everything stays so.
  expect(linesOf(5)).toStrictEqual(['* block']);
});

test('the rules of a service that guarded nothing yet are left as written', () => {
  const { database, migrate, linesOf } = open();
  write(database, 1, ['* allow']);
  migrate();

  expect(linesOf(1)).toStrictEqual(['* allow']);
});

/**
 * Write a rule, everyone's being the first.
 * @param database - the database
 * @param id - its id
 * @param lines - its lines: `* allow`, `/items full block`; `limit` is five a minute
 */
function write(database: DatabaseSync, id: number, lines: string[]): void {
  const routes: unknown[] = [];
  for (const line of lines) {
    const words = line.split(' ');
    const policy = words.pop();
    const [route, part = null] = words;
    const limits: unknown = policy === 'limit' ? JSON.parse(FEW) : [];
    routes.push({ route: route === '*' ? null : route, part, policy, limits });
  }
  database
    .prepare(
      `INSERT INTO access_rules
        (id, kind, label, addresses, routes, limitScope, note, createdAt)
       VALUES (?1, iif(?1 = 1, 'everyone', 'addresses'), 'Rule', iif(?1 = 1,
         '[]', '["192.0.2.0/24"]'), ?2, 'address', '', 1)
       ON CONFLICT (id) DO UPDATE SET routes = excluded.routes`,
    )
    .run(id, JSON.stringify(routes));
}

function open() {
  const database = new DatabaseSync(':memory:');
  onTestFinished(() => database.close());
  const run = (name: string) => {
    database.exec(readFileSync(join(MIGRATIONS, name), 'utf8'));
  };
  for (const name of readdirSync(MIGRATIONS).toSorted()) {
    if (name.endsWith('.do.sql') && name < '008') run(name);
  }
  const linesOf = (id: number) => {
    const lines: string[] = [];
    for (const row of database
      .prepare(
        `SELECT value ->> '$.route' AS route, value ->> '$.part' AS part,
          value ->> '$.policy' AS policy, value ->> '$.limits' AS limits
         FROM access_rules, json_each(routes)
         WHERE access_rules.id = ? ORDER BY key`,
      )
      .all(id)) {
      const { route, part, policy, limits } = row;

      expect(limits).toBe(policy === 'limit' ? FEW : '[]');

      lines.push(
        [route ?? '*', part, policy].filter((word) => word !== null).join(' '),
      );
    }
    return lines;
  };
  return { database, migrate: () => run('008.do.sql'), linesOf };
}
