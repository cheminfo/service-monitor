import { existsSync, linkSync, renameSync, unlinkSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { EARLIER_SCHEMA_TABLE } from './migrate.ts';

/**
 * Rename a monitor store made before service-monitor-backend 0.8, which the
 * store refuses to open, so the next open makes a new one and the old lines
 * stay on the disk.
 *
 * - A store of a later version, or a missing one, is left alone.
 * - Several processes may call it at once: one of them renames the file.
 * @param file - The store, `monitor.sqlite`.
 * @returns Whether this call renamed it.
 */
export function setAsideMonitorStore(file: string): boolean {
  if (!existsSync(file) || !isEarlierStore(file)) return false;
  const kept = file.replace(/\.sqlite$/, '-before-0.8.sqlite');
  try {
    // Unlike a rename, a link never replaces a file another process set aside.
    linkSync(file, kept);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'EEXIST' || code === 'ENOENT') return false;
    throw error;
  }
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(file + suffix)) renameSync(file + suffix, kept + suffix);
  }
  unlinkSync(file);
  return true;
}

function isEarlierStore(file: string): boolean {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const row = database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(EARLIER_SCHEMA_TABLE);
    return row !== undefined;
  } finally {
    database.close();
  }
}
