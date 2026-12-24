import type { DatabaseSync } from 'node:sqlite';

import type { RequestRow } from '../requests/requestStatements.ts';
import { REQUEST_COLUMNS, valuesOf } from '../requests/requestStatements.ts';
import { DAY } from '../requests/requestStatistics.ts';
import { TypedStatement } from '../store/TypedStatement.ts';
import type { UsageRecords } from '../usage/UsageRecords.ts';
import { monthOf } from '../usage/foldUsage.ts';

/**
 * How far the access log has been read.
 */
export interface RestoreProgress {
  /**
   * The requests before this instant are read, in unix milliseconds.
   */
  until: number;
  /**
   * The day being read, `''` before the first.
   */
  day: string;
  /**
   * The lines of that day already read.
   */
  lines: number;
  /**
   * The id of the next request restored; null before the first.
   */
  nextId: number | null;
}

/**
 * How long a request restored counts: past `requestsSince` it is kept, past
 * `countsSince` it is counted by hour and by address, and it always counts in
 * the usage.
 */
export interface RestoreLimits {
  requestsSince: number;
  countsSince: number;
}

/**
 * The requests read again from the access log, in the store. Each batch is
 * written with how far the log has been read, so one interrupted goes on
 * without losing a request or counting it twice.
 */
export class RestoreRecords {
  readonly #db: DatabaseSync;
  readonly #usage: UsageRecords;
  readonly #statements: ReturnType<typeof prepareRestoreStatements>;

  /**
   * Write through the store's connection.
   * @param database - the store's connection, its tables migrated
   * @param usage - counts the requests by day and by month
   */
  constructor(database: DatabaseSync, usage: UsageRecords) {
    this.#db = database;
    this.#usage = usage;
    this.#statements = prepareRestoreStatements(database);
  }

  /**
   * Start reading the log, or go on.
   * @param startedAt - when this process started: it records what comes since
   * @returns how far it was read, or null when it was read to its end
   */
  begin(startedAt: number): RestoreProgress | null {
    return this.#write(() => {
      const { read, setUntil, first, firstDay } = this.#statements;
      const state = read.getRequired();
      if (state.finishedAt !== null) return null;
      if (state.until === null) {
        const day = firstDay.get()?.start ?? Infinity;
        const at = first.get()?.at ?? Infinity;
        // The requests of the first day counted may already be deleted.
        const recordedSince = at < day + DAY ? at : day;
        state.until = Math.min(Math.floor(startedAt), recordedSince);
        setUntil.run(state.until);
      }
      const { until, day, lines, nextId } = state;
      return { until, day, lines, nextId };
    });
  }

  /**
   * The id before which a number of requests fit, below those recorded.
   * @param count - how many
   * @returns the first id
   */
  firstId(count: number): number {
    const { least } = this.#statements;
    return Math.min(1, least.get()?.id ?? 1) - count;
  }

  /**
   * Write requests, and how far the log was read.
   * @param rows - the requests, in the order they arrived
   * @param from - how far it was read before them
   * @param to - how far it is read with them
   * @param to.day - the day being read
   * @param to.lines - the lines of that day read
   * @param limits - which are kept, and which are only counted
   * @returns how far it is read
   * @throws {Error} When another process has read further.
   */
  write(
    rows: readonly RequestRow[],
    from: RestoreProgress,
    to: { day: string; lines: number },
    limits: RestoreLimits,
  ): RestoreProgress {
    return this.#write(() => {
      const { insert, remove, advance } = this.#statements;
      let nextId = from.nextId ?? this.firstId(rows.length);
      for (const row of rows) {
        if (row.at < limits.countsSince) continue;
        insert.run(nextId, ...valuesOf(row));
        // The triggers have counted it by then.
        if (row.at < limits.requestsSince) remove.run(nextId);
        else nextId++;
      }
      this.#usage.add(rows, 'restored');
      const { changes } = advance.run(
        to.day,
        to.lines,
        nextId,
        from.day,
        from.lines,
      );
      if (Number(changes) !== 1) {
        throw new Error('another process reads the access log');
      }
      return { until: from.until, ...to, nextId };
    });
  }

  /**
   * The log is read: the addresses it names are known from now on.
   * @param until - the instant it was read to
   * @param now - the current instant, in unix milliseconds
   */
  finish(until: number, now: number): void {
    this.#write(() => {
      const { finish, shared, uncount, know, clear } = this.#statements;
      if (Number(finish.run(now).changes) !== 1) return;
      // An address on both sides of the instant was new to both.
      const day = Math.floor(until / DAY) * DAY;
      if (Math.floor(now / DAY) * DAY === day) {
        uncount.run(shared.getRequired(day).addresses, 'day', day);
      }
      const month = monthOf(until);
      if (monthOf(now) === month) {
        uncount.run(shared.getRequired(month).addresses, 'month', month);
      }
      know.run(month);
      clear.run();
    });
  }

  #write<T>(work: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.#db.exec('COMMIT');
      return result;
    } catch (error: unknown) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }
}

function prepareRestoreStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  return {
    read: prepare<{
      until: number | null;
      day: string;
      lines: number;
      nextId: number | null;
      finishedAt: number | null;
    }>('SELECT until, day, lines, nextId, finishedAt FROM request_restore'),
    setUntil: prepare<never>('UPDATE request_restore SET until = ?'),
    advance: prepare<never>(
      `UPDATE request_restore SET day = ?, lines = ?, nextId = ?
       WHERE day = ? AND lines = ? AND finishedAt IS NULL`,
    ),
    finish: prepare<never>(
      'UPDATE request_restore SET finishedAt = ? WHERE finishedAt IS NULL',
    ),
    first: prepare<{ at: number }>(
      'SELECT at FROM requests ORDER BY at LIMIT 1',
    ),
    firstDay: prepare<{ start: number }>(
      `SELECT start FROM usage_counts WHERE period = 'day'
       ORDER BY start LIMIT 1`,
    ),
    least: prepare<{ id: number | null }>('SELECT min(id) AS id FROM requests'),
    insert: prepare<never>(
      `INSERT INTO requests (${REQUEST_COLUMNS})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    remove: prepare<never>('DELETE FROM requests WHERE id = ?'),
    shared: prepare<{ addresses: number }>(
      `SELECT count(*) AS addresses FROM restored_visitors
       JOIN usage_visitors USING (address)
       WHERE restored_visitors.lastAt >= ?`,
    ),
    uncount: prepare<never>(
      `UPDATE usage_counts SET addresses = addresses - ?
       WHERE dimension = 'total' AND period = ? AND start = ?`,
    ),
    know: prepare<never>(
      `INSERT INTO usage_visitors
       SELECT address, lastAt FROM restored_visitors WHERE lastAt >= ?
       ON CONFLICT DO UPDATE SET lastAt = max(lastAt, excluded.lastAt)`,
    ),
    clear: prepare<never>('DELETE FROM restored_visitors'),
  };
}
