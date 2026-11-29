import type { DatabaseSync } from 'node:sqlite';

import { TypedStatement } from '../store/TypedStatement.ts';

/**
 * A row of `jobs`.
 */
export interface JobRow {
  id: string;
  role: string;
  position: number;
  title: string;
  what: string;
  /**
   * JSON; null when the job runs only on request or at start.
   */
  schedule: string | null;
  atStart: number;
  startable: number;
  confirm: string | null;
  declaredAt: number;
  nextAt: number | null;
  requestedAt: number | null;
  requestedBy: string | null;
}

/**
 * A row of `job_runs`.
 */
export interface JobRunRow {
  id: number;
  job: string;
  trigger: string;
  requestedBy: string | null;
  startedAt: number;
  finishedAt: number | null;
  status: string;
  summary: string | null;
}

const JOB_COLUMNS = `id, role, position, title, what, schedule, atStart,
  startable, confirm, declaredAt, nextAt, requestedAt, requestedBy`;

const RUN_COLUMNS =
  'id, job, trigger, requestedBy, startedAt, finishedAt, status, summary';

/**
 * The statements of the jobs and their runs, prepared once.
 * @param database - the store's connection
 * @returns them, by what they do
 */
export function prepareJobStatements(database: DatabaseSync) {
  const prepare = <T extends object>(sql: string) =>
    new TypedStatement<T>(database.prepare(sql));
  return {
    // A job declared again keeps when it runs next and who asked for it.
    declare: prepare<never>(
      `INSERT INTO jobs (id, role, position, title, what, schedule, atStart,
         startable, confirm, declaredAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         role = excluded.role, position = excluded.position,
         title = excluded.title, what = excluded.what,
         schedule = excluded.schedule, atStart = excluded.atStart,
         startable = excluded.startable, confirm = excluded.confirm,
         declaredAt = excluded.declaredAt`,
    ),
    idsOfRole: prepare<{ id: string }>('SELECT id FROM jobs WHERE role = ?'),
    forget: prepare<never>('DELETE FROM jobs WHERE id = ?'),
    forgetRuns: prepare<never>('DELETE FROM job_runs WHERE job = ?'),
    byId: prepare<JobRow>(`SELECT ${JOB_COLUMNS} FROM jobs WHERE id = ?`),
    all: prepare<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM jobs ORDER BY role, position, id`,
    ),
    interruptRunning: prepare<never>(
      `UPDATE job_runs SET status = 'interrupted', finishedAt = ?
       WHERE status = 'running'
         AND job IN (SELECT id FROM jobs WHERE role = ?)`,
    ),
    // Read before it is cleared: an UPDATE returns the row as it became.
    oldestRequest: prepare<{
      id: string;
      requestedAt: number;
      requestedBy: string | null;
    }>(
      `SELECT id, requestedAt, requestedBy FROM jobs
       WHERE role = ? AND requestedAt IS NOT NULL
       ORDER BY requestedAt, position LIMIT 1`,
    ),
    takeRequest: prepare<never>(
      `UPDATE jobs SET requestedAt = NULL, requestedBy = NULL
       WHERE id = ? AND requestedAt = ?`,
    ),
    // Asked for again before its process took it, it keeps the first asking.
    request: prepare<never>(
      `UPDATE jobs SET
         requestedBy = CASE WHEN requestedAt IS NULL THEN ? ELSE requestedBy END,
         requestedAt = coalesce(requestedAt, ?)
       WHERE id = ?`,
    ),
    setNextAt: prepare<never>('UPDATE jobs SET nextAt = ? WHERE id = ?'),
    startRun: prepare<{ id: number }>(
      `INSERT INTO job_runs (job, trigger, requestedBy, hostname, pid,
         startedAt, status)
       VALUES (?, ?, ?, ?, ?, ?, 'running') RETURNING id`,
    ),
    progress: prepare<never>(
      `UPDATE job_runs SET summary = ? WHERE id = ? AND status = 'running'`,
    ),
    finishRun: prepare<never>(
      'UPDATE job_runs SET status = ?, summary = ?, finishedAt = ? WHERE id = ?',
    ),
    runsOf: prepare<JobRunRow>(
      `SELECT ${RUN_COLUMNS} FROM job_runs WHERE job = ?
       ORDER BY id DESC LIMIT ?`,
    ),
    lastEnded: prepare<JobRunRow>(
      `SELECT ${RUN_COLUMNS} FROM job_runs
       WHERE job = ? AND status != 'running' ORDER BY id DESC LIMIT 1`,
    ),
    running: prepare<JobRunRow>(
      `SELECT ${RUN_COLUMNS} FROM job_runs
       WHERE job = ? AND status = 'running' ORDER BY id DESC LIMIT 1`,
    ),
    pruneRuns: prepare<never>(
      `DELETE FROM job_runs WHERE id IN (
         SELECT id FROM job_runs WHERE job = ? AND status != 'running'
         ORDER BY id DESC LIMIT -1 OFFSET ?)`,
    ),
    pruneOrphans: prepare<never>(
      'DELETE FROM job_runs WHERE job NOT IN (SELECT id FROM jobs)',
    ),
  };
}

/**
 * The statements of the jobs.
 */
export type JobStatements = ReturnType<typeof prepareJobStatements>;
