import type { DatabaseSync } from 'node:sqlite';

import type {
  JobRunStatus,
  JobRunView,
  JobTrigger,
  JobView,
} from '../jobTypes.ts';

import type { DeclaredJob, JobRequestOutcome } from './jobRows.ts';
import { jobOf, runOf } from './jobRows.ts';
import type { JobStatements } from './jobStatements.ts';
import { prepareJobStatements } from './jobStatements.ts';

/**
 * How many ended runs of each job are kept.
 */
export const KEPT_RUNS = 100;

/**
 * The jobs every process declared, the requests waiting for them, and their
 * runs, in the monitor store: one file every process of the service opens.
 */
export class JobRecords {
  readonly #db: DatabaseSync;
  readonly #statements: JobStatements;

  /**
   * Read and write the jobs through the store's connection.
   * @param database - the store's connection, its tables migrated
   */
  constructor(database: DatabaseSync) {
    this.#db = database;
    this.#statements = prepareJobStatements(database);
  }

  /**
   * Keep what a process runs, in its order, forgetting the jobs it declared
   * before and no longer does, with their runs; a job declared again keeps
   * when it runs next, who asked for it, and its runs.
   * @param role - the process
   * @param jobs - what it runs
   * @param now - the current instant, in unix milliseconds
   */
  declare(role: string, jobs: readonly DeclaredJob[], now: number): void {
    const statements = this.#statements;
    const declared = new Set<string>();
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      for (let position = 0; position < jobs.length; position++) {
        const job = jobs[position] as DeclaredJob;
        declared.add(job.id);
        statements.declare.run(
          job.id,
          role,
          position,
          job.title,
          job.what,
          job.schedule === null ? null : JSON.stringify(job.schedule),
          job.atStart ? 1 : 0,
          job.startable ? 1 : 0,
          job.confirm,
          now,
        );
      }
      for (const { id } of statements.idsOfRole.all(role)) {
        if (declared.has(id)) continue;
        statements.forget.run(id);
        statements.forgetRuns.run(id);
      }
      this.#db.exec('COMMIT');
    } catch (error: unknown) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * Mark as interrupted the runs a process of this role left running: it was
   * killed or restarted before they ended.
   * @param role - the process, starting again
   * @param now - the current instant, in unix milliseconds
   * @returns how many there were
   */
  interruptRunning(role: string, now: number): number {
    return Number(this.#statements.interruptRunning.run(now, role).changes);
  }

  /**
   * Ask for a job; asked for again before its process took it, it keeps the
   * first asking.
   * @param id - the job
   * @param requestedBy - who asks; null when the host does not say
   * @param now - the current instant, in unix milliseconds
   * @returns when it was asked for, or why it cannot be
   */
  request(
    id: string,
    requestedBy: string | null,
    now: number,
  ): JobRequestOutcome {
    const job = this.#statements.byId.get(id);
    if (job === undefined) return { kind: 'unknown' };
    if (job.startable === 0) return { kind: 'not-startable' };
    this.#statements.request.run(requestedBy, now, id);
    return {
      kind: 'requested',
      requestedAt: this.#statements.byId.get(id)?.requestedAt ?? now,
    };
  }

  /**
   * Take the oldest request waiting for a process, clearing it.
   * @param role - the process
   * @returns the job asked for and who asked, or undefined when none waits
   */
  takeRequest(
    role: string,
  ): { id: string; requestedBy: string | null } | undefined {
    const oldest = this.#statements.oldestRequest.get(role);
    if (oldest === undefined) return undefined;
    // Taken by nobody else meanwhile: a second process of the same role
    // reads the same row, and only one of the two clears it.
    const { changes } = this.#statements.takeRequest.run(
      oldest.id,
      oldest.requestedAt,
    );
    if (Number(changes) !== 1) return undefined;
    return { id: oldest.id, requestedBy: oldest.requestedBy };
  }

  /**
   * Say when a job starts next by itself.
   * @param id - the job
   * @param nextAt - unix milliseconds; null when it will not
   */
  setNextAt(id: string, nextAt: number | null): void {
    this.#statements.setNextAt.run(nextAt, id);
  }

  /**
   * Record that a run started.
   * @param job - the job
   * @param run - what started it, and where it runs
   * @param run.trigger - the schedule, an operator, or the start of the process
   * @param run.requestedBy - who asked for it
   * @param run.hostname - where it runs
   * @param run.pid - which process
   * @param now - the current instant, in unix milliseconds
   * @returns its id
   */
  startRun(
    job: string,
    run: {
      trigger: JobTrigger;
      requestedBy: string | null;
      hostname: string;
      pid: number;
    },
    now: number,
  ): number {
    const row = this.#statements.startRun.get(
      job,
      run.trigger,
      run.requestedBy,
      run.hostname,
      run.pid,
      now,
    );
    return row?.id ?? 0;
  }

  /**
   * Keep the last line of progress a running run gave.
   * @param runId - the run
   * @param line - what it said
   */
  progress(runId: number, line: string): void {
    this.#statements.progress.run(line, runId);
  }

  /**
   * Record how a run ended.
   * @param runId - the run
   * @param status - how it went
   * @param summary - one line: what it did, or why it failed
   * @param now - the current instant, in unix milliseconds
   */
  finishRun(
    runId: number,
    status: Exclude<JobRunStatus, 'running'>,
    summary: string | null,
    now: number,
  ): void {
    this.#statements.finishRun.run(status, summary, now, runId);
  }

  /**
   * A job's runs, the newest first.
   * @param job - the job
   * @param limit - the most read
   * @returns them
   */
  runsOf(job: string, limit = 20): JobRunView[] {
    const rows = this.#statements.runsOf.all(job, limit);
    const runs: JobRunView[] = [];
    for (const row of rows) runs.push(runOf(row));
    return runs;
  }

  /**
   * Every job, by process then in the order its process declared them, each
   * with the run going on and the last that ended.
   * @returns them
   */
  read(): JobView[] {
    const statements = this.#statements;
    const jobs: JobView[] = [];
    for (const row of statements.all.all()) {
      const running = statements.running.get(row.id);
      const last = statements.lastEnded.get(row.id);
      jobs.push(
        jobOf(
          row,
          running === undefined ? null : runOf(running),
          last === undefined ? null : runOf(last),
        ),
      );
    }
    return jobs;
  }

  /**
   * Keep only the last {@link KEPT_RUNS} ended runs of each job, and none of
   * a job no process declares any more.
   * @returns how many runs were deleted
   */
  prune(): number {
    const statements = this.#statements;
    let deleted = Number(statements.pruneOrphans.run().changes);
    for (const row of statements.all.all()) {
      deleted += Number(statements.pruneRuns.run(row.id, KEPT_RUNS).changes);
    }
    return deleted;
  }
}
