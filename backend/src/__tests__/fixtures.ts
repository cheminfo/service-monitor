import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { onTestFinished } from 'vitest';

import type { RequestRow } from '../requests/requestStatements.ts';
import { MonitorStore } from '../store/MonitorStore.ts';
import type { LogRow } from '../store/statements.ts';

/**
 * A store in memory, closed when the calling test finishes.
 * @param maxScanLines - the most recent lines a text search reads
 * @returns the store
 */
export async function openStore(maxScanLines?: number): Promise<MonitorStore> {
  const store = await MonitorStore.open(':memory:', { maxScanLines });
  onTestFinished(() => store.close());
  return store;
}

/**
 * A file in a directory removed when the calling test finishes.
 * @returns its path
 */
export function temporaryFile(): string {
  const directory = mkdtempSync(join(tmpdir(), 'service-monitor-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, 'monitor.sqlite');
}

/**
 * A line as the store keeps it.
 * @param row - what differs from an info line of the server
 * @returns the line
 */
export function logRow(row: Partial<LogRow> = {}): LogRow {
  return {
    at: 1_790_000_000_000,
    level: 30,
    topic: 'main',
    role: 'server',
    pid: 7,
    hostname: 'host',
    message: 'a line',
    meta: null,
    ...row,
  };
}

/**
 * A request as the recorder writes it, at 10:00 UTC on 2026-09-21.
 * @param row - what differs from a request served from the cache
 * @returns the row
 */
export function requestRow(row: Partial<RequestRow> = {}): RequestRow {
  return {
    at: 1_790_071_200_000,
    durationMs: 12,
    method: 'GET',
    route: '/v1/items/:id',
    part: '',
    path: '/v1/items/7',
    status: 200,
    address: '192.0.2.1',
    ruleId: null,
    access: 'allowed',
    refusal: null,
    source: 'cache',
    detail: null,
    userAgent: null,
    bytes: 0,
    referrer: '',
    ...row,
  };
}
