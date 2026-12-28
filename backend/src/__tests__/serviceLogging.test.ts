import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, onTestFinished, test } from 'vitest';

import { createServiceLogging, logLevel } from '../logging.ts';

import { openStore } from './fixtures.ts';

/**
 * What a logger writes to the standard output, kept in a list.
 * @returns the lines, and the stream that takes them
 */
function capturedOutput() {
  const lines: string[] = [];
  return { lines, output: { write: (line: string) => lines.push(line) } };
}

test('the level is LOG_LEVEL, else info, and silent under the test runner', () => {
  expect(logLevel({ LOG_LEVEL: ' debug ' })).toBe('debug');
  expect(logLevel({ LOG_LEVEL: '' })).toBe('info');
  expect(logLevel({})).toBe('info');
  expect(logLevel({ NODE_ENV: 'test' })).toBe('silent');
  expect(logLevel({ VITEST: 'true' })).toBe('silent');
  expect(logLevel({ LOG_LEVEL: 'warn', VITEST: 'true' })).toBe('warn');
});

test("a logger's lines reach the output and the monitor store, under its name", async () => {
  const { lines, output } = capturedOutput();
  const { createLogger, logSink } = createServiceLogging({
    level: 'info',
    output,
  });
  const store = await openStore();
  onTestFinished(() => logSink.detach());

  createLogger('import').warn({ waiting: 12 }, 'the writer is busy');
  createLogger({ name: 'scheduler' }).info('started');
  await logSink.attach(store, { role: 'server', hostname: 'box' });

  expect(lines).toHaveLength(2);
  expect(
    store.queryLogs({ topics: ['import'] }).logs.map((line) => ({
      topic: line.topic,
      role: line.role,
      levelLabel: line.levelLabel,
      message: line.message,
      meta: line.meta,
    })),
  ).toStrictEqual([
    {
      topic: 'import',
      role: 'server',
      levelLabel: 'warn',
      message: 'the writer is busy',
      meta: { waiting: 12 },
    },
  ]);
  expect(
    store.queryLogs({ topics: ['scheduler'] }).logs.map((line) => line.message),
  ).toStrictEqual(['started']);
});

test('a logger is silent under the test runner unless a level is named', async () => {
  const { lines, output } = capturedOutput();
  const { createLogger, logSink } = createServiceLogging({ output });
  const store = await openStore();
  onTestFinished(() => logSink.detach());

  createLogger('import').error('nothing is written');
  await logSink.attach(store, { role: 'server' });
  logSink.flush();

  expect(lines).toStrictEqual([]);
  expect(store.queryLogs({}).logs).toStrictEqual([]);
});

test("a logger's own level and the shared options apply", () => {
  const { lines, output } = capturedOutput();
  const { createLogger, logSink } = createServiceLogging({
    level: 'info',
    loggerOptions: { serializers: { req: () => 'hidden' } },
    output,
  });
  onTestFinished(() => logSink.detach());

  createLogger({ name: 'quiet', level: 'error' }).warn('below its level');
  createLogger('loud').info({ req: { password: 'secret' } }, 'a request');

  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0] ?? '')).toMatchObject({
    name: 'loud',
    msg: 'a request',
    req: 'hidden',
  });
});

test('keepServiceLog keeps the lines in the service log until it is closed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'service-logging-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const { lines, output } = capturedOutput();
  const { createLogger, keepServiceLog, logSink } = createServiceLogging({
    level: 'info',
    output,
  });
  onTestFinished(() => logSink.detach());
  const logger = createLogger('server');

  const close = keepServiceLog(directory);
  logger.info('kept');
  await close();
  logger.info('not kept');

  const kept = readFileSync(join(directory, 'service', 'service_log'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { name: string; msg: string });

  expect(kept.map(({ name, msg }) => ({ name, msg }))).toStrictEqual([
    { name: 'server', msg: 'kept' },
  ]);
  expect(lines).toHaveLength(2);
});
