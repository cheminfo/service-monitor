import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { DataPanel } from '../DataPanel.tsx';
import type { DataUsage } from '../types.ts';

import { NOW } from './fixtures.ts';
import { visibleTexts } from './markup.ts';

const MIB = 1024 ** 2;

const DATA: DataUsage = {
  measuredAt: NOW - 30_000,
  size: 900 * MIB,
  files: 1204,
  databases: [
    { path: 'sqlite/db.sqlite', size: 300 * MIB },
    { path: 'sqlite/monitor.sqlite', size: 20 * MIB },
  ],
  logs: {
    size: 5 * MIB,
    files: 12,
    firstDay: '2026-10-10',
    lastAt: NOW - 120_000,
  },
};

/**
 * What a reader sees of a data directory.
 * @param data - what differs from the directory of the tests
 * @returns the texts, in order
 */
function textsOf(data: Partial<DataUsage> = {}): string[] {
  return visibleTexts(
    renderToStaticMarkup(<DataPanel data={{ ...DATA, ...data }} now={NOW} />),
  );
}

test('the folder, each database and the logs have their own size', () => {
  expect(textsOf()).toStrictEqual([
    'Data folder',
    '900 MB',
    '1,204 files, databases and logs included',
    'SQLite databases',
    '320 MB',
    'sqlite/db.sqlite',
    '300 MB',
    'sqlite/monitor.sqlite',
    '20.0 MB',
    'Logs',
    '5.0 MB',
    '12 files · first 10 Oct 2026 · last written 2 minutes ago',
    'Measured just now.',
  ]);
});

test('a folder without databases or logs says so', () => {
  const texts = textsOf({ files: 1, databases: [], logs: null });

  expect(texts).toContain('1 file, databases and logs included');
  expect(texts).toContain('None');
  expect(texts).toContain('No file in logs/');
});

test('past eight databases, the smaller ones are counted', () => {
  const databases = Array.from({ length: 10 }, (_, index) => ({
    path: `sqlite/${index}.sqlite`,
    size: MIB,
  }));

  expect(textsOf({ databases })).toContain('and 2 smaller');
});
