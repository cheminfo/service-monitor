import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, test } from 'vitest';

import { MonitorStore } from '../store/MonitorStore.ts';
import { setAsideMonitorStore } from '../store/setAsideMonitorStore.ts';

import { temporaryFile } from './fixtures.ts';

test('a store of an earlier version is kept under another name, and a new one opens', async () => {
  const file = temporaryFile();
  const earlier = new DatabaseSync(file);
  earlier.exec('CREATE TABLE service_monitor_version (version INTEGER)');
  earlier.close();

  await expect(MonitorStore.open(file)).rejects.toThrow('earlier');
  expect(setAsideMonitorStore(file)).toBe(true);
  expect(existsSync(join(dirname(file), 'monitor-before-0.8.sqlite'))).toBe(
    true,
  );

  const store = await MonitorStore.open(file);
  store.close();

  expect(setAsideMonitorStore(file)).toBe(false);
});

test('a missing store is left alone', () => {
  const file = temporaryFile();

  expect(setAsideMonitorStore(file)).toBe(false);
  expect(existsSync(file)).toBe(false);
});
