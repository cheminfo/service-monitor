import { DatabaseSync } from 'node:sqlite';

import { expect, test } from 'vitest';

import { MonitorStore } from '../store/MonitorStore.ts';
import { SCHEMA_TABLE } from '../store/migrate.ts';

import { logRow, temporaryFile } from './fixtures.ts';

test('every process writes to one file, each through its own connection', async () => {
  const path = temporaryFile();
  const [server, importer] = await Promise.all([
    MonitorStore.open(path),
    MonitorStore.open(path),
  ]);
  server.insertLogs([logRow({ role: 'server', message: 'listening' })]);
  importer.insertLogs([logRow({ role: 'import', message: 'batch 1' })]);
  server.insertLogs([logRow({ role: 'server', message: 'GET /' })]);
  importer.close();

  expect(
    server.queryLogs({}).logs.map((line) => [line.role, line.message]),
  ).toStrictEqual([
    ['server', 'GET /'],
    ['import', 'batch 1'],
    ['server', 'listening'],
  ]);

  server.close();
});

test("the host's own tables and migrations live in the same file", async () => {
  const path = temporaryFile();
  const host = new DatabaseSync(path);
  host.exec(`
    CREATE TABLE schemaversion (version INTEGER, name TEXT, md5 TEXT, run_at TEXT);
    INSERT INTO schemaversion VALUES (2, 'samples', 'x', '2026-10-01');
    CREATE TABLE samples (at INTEGER PRIMARY KEY);
  `);

  const store = await MonitorStore.open(path);
  store.close();

  const hostVersion = host
    .prepare('SELECT max(version) AS version FROM schemaversion')
    .get()?.version;
  const storeVersion = host
    .prepare('SELECT max(version) AS version FROM service_monitor_schema')
    .get()?.version;

  expect(SCHEMA_TABLE).toBe('service_monitor_schema');
  expect([hostVersion, storeVersion]).toStrictEqual([2, 1]);

  host.close();
});

test('a file of the earlier migrations is refused, and kept as it was', async () => {
  const path = temporaryFile();
  const earlier = new DatabaseSync(path);
  earlier.exec(`
    CREATE TABLE service_monitor_version (version INTEGER PRIMARY KEY);
    INSERT INTO service_monitor_version VALUES (10);
    CREATE TABLE logs (id INTEGER PRIMARY KEY);
  `);

  await expect(MonitorStore.open(path)).rejects.toThrow(
    `${path} holds the tables of an earlier service-monitor-backend, which are no longer migrated. Delete the file, or drop its tables, and they are made again.`,
  );

  expect(
    earlier
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name),
  ).toStrictEqual(['service_monitor_version', 'logs']);

  earlier.close();
});
