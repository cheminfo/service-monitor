import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, onTestFinished, test } from 'vitest';

const MIGRATIONS = join(import.meta.dirname, '../store/migrations');
const HOUR = 3_600_000;
const FULL = '/items?mode=full';

test('a part named with its route becomes a field of its own, and back', () => {
  const { database, run, all } = open();
  const limits = [{ requests: 5, windowMs: 60_000 }];
  const routes = JSON.stringify([
    { route: null, policy: 'limit', limits },
    { route: '/items', policy: 'allow', limits: [] },
    { route: FULL, policy: 'block', limits: [] },
  ]);
  database
    .prepare("UPDATE access_rules SET routes = ? WHERE kind = 'everyone'")
    .run(routes);
  database.exec(`
    INSERT INTO access_routes (route, needsToken)
    VALUES ('/items', 0), ('/items/:id?', 0), ('${FULL}', 1);
    INSERT INTO access_usage (caller, windowMs, startedAt, used) VALUES
      ('address:192.0.2.1 /items', 60000, 1, 2),
      ('address:192.0.2.1 ${FULL}', 60000, 1, 3);
    INSERT INTO requests (at, durationMs, method, route, path, status, address,
      access, source)
    VALUES
      (${HOUR + 1}, 1, 'GET', '/items', '/items', 200, '192.0.2.1', 'allowed',
        ''),
      (${HOUR + 2}, 1, 'GET', '${FULL}', '/items', 200, '192.0.2.1',
        'allowed', ''),
      (${HOUR + 3}, 1, 'GET', '/items/:id?', '/items', 200, '192.0.2.1',
        'allowed', '');
  `);
  const kept = {
    rules: 'SELECT routes FROM access_rules',
    routes: 'SELECT * FROM access_routes ORDER BY route',
    usage: 'SELECT caller, used FROM access_usage ORDER BY used',
    requests: 'SELECT * FROM requests ORDER BY id',
    hours: 'SELECT * FROM request_hours ORDER BY route',
    settings: 'SELECT * FROM access_settings',
  };
  const read = () =>
    Object.fromEntries(
      Object.entries(kept).map(([name, sql]) => [name, all(sql)]),
    );
  const before = read();

  run('006.do.sql');

  expect(JSON.parse(all(kept.rules)[0]?.routes as string)).toStrictEqual([
    { route: null, part: null, policy: 'limit', limits },
    { route: '/items', part: null, policy: 'allow', limits: [] },
    { route: '/items', part: 'full', policy: 'block', limits: [] },
  ]);
  expect(all('SELECT * FROM access_routes ORDER BY route, part')).toStrictEqual(
    [
      { route: '/items', part: '', needsToken: 0 },
      { route: '/items', part: 'full', needsToken: 1 },
      { route: '/items/:id?', part: '', needsToken: 0 },
    ],
  );
  expect(all(kept.usage)).toStrictEqual([
    { caller: 'address:192.0.2.1 /items', used: 2 },
    { caller: 'address:192.0.2.1 /items full', used: 3 },
  ]);

  const places = [
    { route: '/items', part: '' },
    { route: '/items', part: 'full' },
    { route: '/items/:id?', part: '' },
  ];

  expect(all('SELECT route, part FROM requests ORDER BY id')).toStrictEqual(
    places,
  );
  expect(
    all('SELECT route, part FROM request_hours ORDER BY route, part'),
  ).toStrictEqual(places);

  // As a server declares it, which gives the parameter its name back.
  database.exec("UPDATE access_settings SET partName = 'mode'");
  run('006.undo.sql');

  expect(read()).toStrictEqual(before);

  run('006.do.sql');
  database.exec(`INSERT INTO requests (at, durationMs, method, route, part,
      path, status, address, access, source)
    VALUES (${HOUR + 4}, 1, 'GET', '/items', 'full', '/items', 500,
      '192.0.2.1', 'allowed', '')`);

  expect(
    all(`SELECT requests, serverErrors FROM request_hours
      WHERE part = 'full'`),
  ).toStrictEqual([{ requests: 2, serverErrors: 1 }]);
});

function open() {
  const database = new DatabaseSync(':memory:');
  onTestFinished(() => database.close());
  const run = (name: string) => {
    database.exec(readFileSync(join(MIGRATIONS, name), 'utf8'));
  };
  for (const version of ['001', '002', '003', '004', '005']) {
    run(`${version}.do.sql`);
  }
  const all = (sql: string) => {
    const rows: Array<Record<string, unknown>> = [];
    for (const row of database.prepare(sql).all()) rows.push({ ...row });
    return rows;
  };
  return { database, run, all };
}
