import type {
  JobRunStatus,
  JobRunView,
  JobSchedule,
  JobTrigger,
  JobView,
} from '../jobTypes.ts';

import type { JobRow, JobRunRow } from './jobStatements.ts';

/**
 * A job as its process declares it to the store.
 */
export interface DeclaredJob {
  id: string;
  title: string;
  what: string;
  schedule: JobSchedule | null;
  atStart: boolean;
  startable: boolean;
  confirm: string | null;
}

/**
 * What an operator's request for a job came to.
 */
export type JobRequestOutcome =
  | { kind: 'requested'; requestedAt: number }
  | { kind: 'unknown' }
  | { kind: 'not-startable' };

/**
 * A run as the routes answer it.
 * @param row - its row
 * @returns the run
 */
export function runOf(row: JobRunRow): JobRunView {
  return {
    id: row.id,
    trigger: row.trigger as JobTrigger,
    requestedBy: row.requestedBy,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    status: row.status as JobRunStatus,
    summary: row.summary,
  };
}

/**
 * A job as the routes answer it.
 * @param row - its row
 * @param running - the run going on
 * @param last - the last run that ended
 * @returns the job
 */
export function jobOf(
  row: JobRow,
  running: JobRunView | null,
  last: JobRunView | null,
): JobView {
  return {
    id: row.id,
    role: row.role,
    title: row.title,
    what: row.what,
    schedule: parseSchedule(row.schedule),
    atStart: row.atStart === 1,
    startable: row.startable === 1,
    confirm: row.confirm,
    declaredAt: row.declaredAt,
    nextAt: row.nextAt,
    requestedAt: row.requestedAt,
    requestedBy: row.requestedBy,
    running,
    last,
  };
}

/**
 * A schedule kept as JSON.
 * @param text - its text
 * @returns it, or null when there is none or it cannot be read
 */
function parseSchedule(text: string | null): JobSchedule | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null
      ? (value as JobSchedule)
      : null;
  } catch {
    return null;
  }
}
