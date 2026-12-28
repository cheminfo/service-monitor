import { serviceLog } from 'fastify-apache-logs';
import type { Logger, LoggerOptions } from 'pino';
import pino from 'pino';

import { LogSink } from './LogSink.ts';

/**
 * What takes the lines of a logger, one JSON object each.
 */
export interface LineStream {
  write: (line: string) => unknown;
}

/**
 * How the loggers of a service are made.
 */
export interface ServiceLoggingOptions {
  /**
   * The level of a logger whose own options name none.
   * @default logLevel()
   */
  level?: string;
  /**
   * What every logger takes beside its own options, `serializers` above all.
   * @default {}
   */
  loggerOptions?: LoggerOptions;
  /**
   * Where the lines go beside the monitor store and the files of the logs.
   * @default the standard output
   */
  output?: LineStream;
}

/**
 * The loggers of one process, all writing to the same places.
 */
export interface ServiceLogging {
  /**
   * Every line the loggers of this process write, kept in the monitor store
   * once the heartbeat attaches it, so the System page reads what every
   * process said. Until then the lines wait, and the standard output has them
   * anyway.
   */
  logSink: LogSink;
  /**
   * A logger writing JSON lines to the standard output, to the monitor store
   * and to the files of the logs once `keepServiceLog` ran. It is silent
   * under the test runner unless the options name a level.
   * @param topic - What the lines are tagged with, `server` or `import`: the
   *   topic the System page filters them by. Pino's own options take the same
   *   name as `name`.
   * @returns The logger.
   */
  createLogger: (topic?: string | LoggerOptions) => Logger;
  /**
   * Keep every line the loggers of this process write in `service/service_log`
   * of a folder, one file a day, for good. One process writes to a folder: a
   * script run by hand never calls it, and writes to the standard output
   * alone.
   * @param directory - The folder of the logs.
   * @returns What closes the file, once its last line is written.
   */
  keepServiceLog: (directory: string) => () => Promise<void>;
}

/**
 * The loggers of a service: one sink for the monitor store, one standard
 * output and one set of files, shared by every logger the process makes.
 * Call it once per process, at module level, and export what it returns.
 * @param options - How the loggers are made.
 * @returns The sink, the logger factory and the file keeper.
 */
export function createServiceLogging(
  options: ServiceLoggingOptions = {},
): ServiceLogging {
  const { level, loggerOptions = {}, output: given } = options;
  const logSink = new LogSink();
  let output: LineStream | undefined;
  let files: ReturnType<typeof serviceLog> | undefined;

  function createLogger(topic: string | LoggerOptions = {}): Logger {
    const own = typeof topic === 'string' ? { name: topic } : topic;
    const merged: LoggerOptions = {
      level: level ?? logLevel(),
      ...loggerOptions,
      ...own,
    };
    if (merged.level === 'silent') return pino(merged);
    output ??= given ?? pino.destination(1);
    // Each stream takes every level, so the logger's alone decides.
    return pino(
      merged,
      pino.multistream([
        { level: 'trace', stream: output },
        { level: 'trace', stream: logSink },
        { level: 'trace', stream: { write: (line) => files?.write(line) } },
      ]),
    );
  }

  function keepServiceLog(directory: string): () => Promise<void> {
    const opened = serviceLog({ directory });
    files = opened;
    return async () => {
      files = undefined;
      await opened.close();
    };
  }

  return { logSink, createLogger, keepServiceLog };
}

/**
 * The level a service logs at: `LOG_LEVEL`, else `info`, and `silent` under
 * the test runner. Compose passes an unset `LOG_LEVEL` through as an empty
 * string, so a blank one is unset too.
 * @param env - The environment to read.
 * @returns The level.
 */
export function logLevel(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.LOG_LEVEL?.trim() ||
    (env.NODE_ENV === 'test' || env.VITEST ? 'silent' : 'info')
  );
}
