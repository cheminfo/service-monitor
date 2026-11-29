import type { JobView } from '../jobTypes.ts';
import type { HealthCheck } from '../types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * What the job checks expect.
 */
export interface JobCheckOptions {
  /**
   * The current instant, in unix milliseconds.
   */
  now: number;
  /**
   * How long past its time a job may not have started, its process idle,
   * before it is late: a process looks for what is due every few seconds.
   * @default 15 minutes
   */
  lateAfterMs?: number;
}

/**
 * Judge the jobs: one late, its process idle past its time, is a process
 * that stopped or hangs; one whose last run failed or was interrupted is
 * tried again, and said so. A job waiting for another of its process to end
 * is neither.
 * @param jobs - every job, with its last run and its next
 * @param options - the instant, and how late is late
 * @returns the judgements; one `ok` when there are scheduled jobs and all is
 *   well, none when there are no jobs
 */
export function jobChecks(
  jobs: readonly JobView[],
  options: JobCheckOptions,
): HealthCheck[] {
  const { now, lateAfterMs = 15 * MINUTE } = options;
  const busy = new Set<string>();
  let isScheduled = false;
  for (const job of jobs) {
    if (job.running !== null) busy.add(job.role);
    if (job.nextAt !== null) isScheduled = true;
  }
  const checks: HealthCheck[] = [];
  for (const job of jobs) {
    if (job.running !== null) continue;
    const late = job.nextAt === null ? 0 : now - job.nextAt;
    if (late > lateAfterMs && !busy.has(job.role)) {
      checks.push({
        id: `job-${job.id}-late`,
        level: late > 2 * HOUR ? 'error' : 'warning',
        message: `"${job.title}" was due ${spell(late)} ago and has not started: check that the ${job.role} process runs.`,
      });
    }
    const waited = job.requestedAt === null ? 0 : now - job.requestedAt;
    if (waited > lateAfterMs && !busy.has(job.role)) {
      checks.push({
        id: `job-${job.id}-waits`,
        level: 'warning',
        message: `"${job.title}" was asked for ${spell(waited)} ago and has not started: check that the ${job.role} process runs.`,
      });
    }
    const last = job.last;
    if (last !== null && last.status !== 'succeeded') {
      const ended = now - (last.finishedAt ?? last.startedAt);
      const what = last.status === 'failed' ? 'failed' : 'was interrupted';
      const why = last.summary === null ? '' : `: ${last.summary}`;
      checks.push({
        id: `job-${job.id}-${last.status}`,
        level: 'warning',
        message: `"${job.title}" ${what} ${spell(ended)} ago${why}.`,
      });
    }
  }
  if (checks.length === 0 && isScheduled) {
    checks.push({
      id: 'jobs',
      level: 'ok',
      message: 'Every scheduled job runs on time.',
    });
  }
  return checks;
}

/**
 * A duration, in the unit a reader takes in at once.
 * @param ms - the duration, in milliseconds
 * @returns it, in minutes, hours or days
 */
function spell(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MINUTE))} min`;
  if (ms < 48 * HOUR) return `${Math.round(ms / HOUR)} h`;
  return `${Math.round(ms / (24 * HOUR))} days`;
}
