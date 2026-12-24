import { createReadStream } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';

/**
 * A file of the access log.
 */
export interface AccessLogFile {
  path: string;
  /**
   * The day it holds, UTC: `2026-12-24`.
   */
  day: string;
}

/**
 * The files of the access log, as fastify-apache-logs writes them:
 * `access_log`, and `access_log.2026-12-23.gz` for a day that has ended.
 * @param directory - the folder of the logs
 * @returns them, the oldest first; none when there is no folder
 */
export async function listAccessLogs(
  directory: string,
): Promise<AccessLogFile[]> {
  const folder = join(directory, 'http');
  let names: string[];
  try {
    names = await readdir(folder);
  } catch (error: unknown) {
    if (isMissing(error)) return [];
    throw error;
  }
  const days = new Map<string, string>();
  for (const name of names.toSorted()) {
    const day = /^access_log\.(?<day>\d{4}-\d{2}-\d{2})(?:\.gz)?$/.exec(name)
      ?.groups?.day;
    // A day being compressed is there twice: its archive comes last, and is
    // complete.
    if (day !== undefined) days.set(day, join(folder, name));
  }
  const files: AccessLogFile[] = [];
  for (const [day, path] of days) files.push({ path, day });
  files.sort((a, b) => a.day.localeCompare(b.day));
  if (names.includes('access_log')) {
    const path = join(folder, 'access_log');
    const { mtime } = await stat(path);
    files.push({ path, day: mtime.toISOString().slice(0, 10) });
  }
  return files;
}

/**
 * Read a file of the access log.
 * @param file - the file
 * @param onDamaged - told when an archive is damaged: its lines end there
 * @yields {string} its lines
 */
export async function* readLines(
  file: AccessLogFile,
  onDamaged?: (error: unknown) => void,
): AsyncGenerator<string> {
  const handle = await open(file.path);
  const content = createReadStream(file.path, { fd: handle });
  try {
    if (!file.path.endsWith('.gz')) {
      yield* createInterface({ input: content, crlfDelay: Infinity });
      return;
    }
    const bytes = Readable.toWeb(content) as ReadableStream<
      Uint8Array<ArrayBuffer>
    >;
    const plain = bytes.pipeThrough(new DecompressionStream('gzip'));
    try {
      yield* linesOf(plain);
    } catch (error: unknown) {
      onDamaged?.(error);
    }
  } finally {
    content.destroy();
    await handle.close();
  }
}

async function* linesOf(
  content: ReadableStream<Uint8Array<ArrayBuffer>>,
): AsyncGenerator<string> {
  let rest = '';
  for await (const text of content.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + text).split('\n');
    rest = lines.pop() ?? '';
    yield* lines;
  }
  if (rest !== '') yield rest;
}

/**
 * Whether a file was not there.
 * @param error - what was thrown
 * @returns whether it was not
 */
export function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
}
