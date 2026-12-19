import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';
import type { LimitUsage, RateLimit } from '../types.ts';

/**
 * A row of `access_usage`, but its key.
 */
interface UsageRow {
  startedAt: number;
  used: number;
}

/**
 * The window running for a caller, and what it used.
 */
interface UsageWindow extends UsageRow {
  caller: string;
  windowMs: number;
  /**
   * What was used here since the window was last written.
   */
  unsaved: number;
}

/**
 * What became of a request held to limits.
 */
export type UsageOutcome =
  | {
      allowed: true;
      /**
       * The limit closest to its end, and what is left of it.
       */
      limit: RateLimit;
      remaining: number;
      endsAt: number;
    }
  | {
      allowed: false;
      /**
       * The limit reached; of several, the one whose window ends last.
       */
      limit: RateLimit;
      endsAt: number;
    };

/**
 * How often the windows that ended are dropped from memory.
 */
const SWEEP_MS = 60_000;

/**
 * The requests each caller was served in the window running for each length
 * of limit.
 *
 * - Counted in memory, and written by `flush`, so a daily limit outlives a
 *   restart.
 * - Several processes sharing the file add up at each flush: between two,
 *   each knows only its own requests.
 * - The count belongs to the caller and the window's length, so a limit
 *   raised during a window keeps what was used.
 */
export class AccessUsage {
  readonly #db: DatabaseSync;
  readonly #statements: ReturnType<typeof prepareUsageStatements>;
  readonly #windows = new Map<string, UsageWindow>();
  readonly #unsaved = new Set<UsageWindow>();
  #sweptAt = 0;

  /**
   * Read and write the usage through the store's connection.
   * @param database - the store's connection, its tables migrated
   */
  constructor(database: DatabaseSync) {
    this.#db = database;
    this.#statements = prepareUsageStatements(database);
  }

  /**
   * Count a request against every limit of its caller, or against none of
   * them when one is reached.
   * @param caller - whose requests count together
   * @param limits - the limits, at least one
   * @param now - the current instant, in unix milliseconds
   * @returns whether it is served, and the limit that says so
   */
  take(
    caller: string,
    limits: readonly RateLimit[],
    now: number,
  ): UsageOutcome {
    const windows: UsageWindow[] = [];
    let reached: UsageOutcome | undefined;
    let tightest: (UsageOutcome & { allowed: true }) | undefined;
    for (const limit of limits) {
      const window = this.#window(caller, limit.windowMs, now);
      windows.push(window);
      const endsAt = window.startedAt + limit.windowMs;
      const remaining = limit.requests - window.used - 1;
      if (remaining < 0) {
        if (reached === undefined || endsAt > reached.endsAt) {
          reached = { allowed: false, limit, endsAt };
        }
      } else if (tightest === undefined || remaining < tightest.remaining) {
        tightest = { allowed: true, limit, remaining, endsAt };
      }
    }
    if (reached !== undefined) return reached;
    if (tightest === undefined) throw new Error('a caller without a limit');
    for (const window of windows) {
      window.used += 1;
      window.unsaved += 1;
      this.#unsaved.add(window);
    }
    return tightest;
  }

  /**
   * How much of each limit a caller used, every process counted.
   * @param caller - whose requests count together
   * @param limits - its limits
   * @param now - the current instant, in unix milliseconds
   * @returns the usage of each limit, in their order
   */
  read(caller: string, limits: readonly RateLimit[], now: number) {
    const usage: LimitUsage[] = [];
    for (const limit of limits) {
      const { windowMs } = limit;
      const running = this.#windows.get(keyOf(caller, windowMs));
      const stored = this.#statements.read.get(caller, windowMs);
      const startedAt = stored?.startedAt ?? running?.startedAt ?? 0;
      const isRunning = startedAt + windowMs > now;
      usage.push({
        ...limit,
        used: isRunning ? (stored?.used ?? 0) + (running?.unsaved ?? 0) : 0,
        endsAt: isRunning ? startedAt + windowMs : null,
      });
    }
    return usage;
  }

  /**
   * Write what was used since the last time, in one transaction, and learn
   * what the other processes counted.
   * @param now - the current instant, in unix milliseconds
   */
  flush(now: number): void {
    if (this.#unsaved.size > 0) {
      this.#db.exec('BEGIN');
      try {
        for (const window of this.#unsaved) {
          const { caller, windowMs, startedAt, unsaved } = window;
          const row = this.#statements.add.get(
            caller,
            windowMs,
            startedAt,
            unsaved,
          ) as UsageRow;
          window.startedAt = row.startedAt;
          window.used = row.used;
        }
        this.#db.exec('COMMIT');
      } catch (error: unknown) {
        this.#db.exec('ROLLBACK');
        throw error;
      }
      for (const window of this.#unsaved) window.unsaved = 0;
      this.#unsaved.clear();
    }
    if (now - this.#sweptAt < SWEEP_MS) return;
    this.#sweptAt = now;
    for (const [key, window] of this.#windows) {
      if (window.startedAt + window.windowMs <= now) this.#windows.delete(key);
    }
  }

  /**
   * Delete the windows that ended.
   * @param now - the current instant, in unix milliseconds
   */
  prune(now: number): void {
    this.#statements.prune.run(now);
  }

  /**
   * The window running for a caller, from memory, else from the store, else
   * one starting now.
   * @param caller - whose requests count together
   * @param windowMs - the window's length
   * @param now - the current instant, in unix milliseconds
   * @returns it
   */
  #window(caller: string, windowMs: number, now: number): UsageWindow {
    const key = keyOf(caller, windowMs);
    const known = this.#windows.get(key);
    if (known !== undefined) {
      if (known.startedAt + windowMs > now) return known;
      this.#unsaved.delete(known);
    }
    const stored = this.#statements.read.get(caller, windowMs);
    const isRunning = stored !== undefined && stored.startedAt + windowMs > now;
    const window: UsageWindow = {
      caller,
      windowMs,
      startedAt: isRunning ? stored.startedAt : now,
      used: isRunning ? stored.used : 0,
      unsaved: 0,
    };
    this.#windows.set(key, window);
    return window;
  }
}

function keyOf(caller: string, windowMs: number): string {
  return `${caller} ${windowMs}`;
}

function prepareUsageStatements(database: DatabaseSync) {
  return {
    read: new TypedStatement<UsageRow>(
      database.prepare(
        'SELECT startedAt, used FROM access_usage WHERE caller = ? AND windowMs = ?',
      ),
    ),
    // A window stored that had ended is replaced; one that started after ours
    // had ended is left alone.
    add: new TypedStatement<UsageRow>(
      database.prepare(
        `INSERT INTO access_usage (caller, windowMs, startedAt, used)
         VALUES (?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET
           used = CASE
             WHEN startedAt + windowMs <= excluded.startedAt THEN excluded.used
             WHEN excluded.startedAt + windowMs <= startedAt THEN used
             ELSE used + excluded.used END,
           startedAt = CASE
             WHEN startedAt + windowMs <= excluded.startedAt
             THEN excluded.startedAt ELSE startedAt END
         RETURNING startedAt, used`,
      ),
    ),
    prune: new TypedStatement<never>(
      database.prepare(
        'DELETE FROM access_usage WHERE startedAt + windowMs <= ?',
      ),
    ),
  };
}
