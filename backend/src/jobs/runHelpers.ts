import { setTimeout as sleep } from 'node:timers/promises';

import type { JobRunView } from '../jobTypes.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import type { JobDefinition, JobResult } from './jobDefinition.ts';
import type { DeclaredJob } from './jobRows.ts';
import { nextRunAt, scheduleProblem } from './nextRunAt.ts';

/**
 * How a run ended, for the store.
 */
export interface Outcome {
  status: 'succeeded' | 'failed' | 'interrupted';
  summary: string | null;
}

/**
 * How a run ended, from what it resolved with.
 * @param result - what `run` resolved with
 * @returns its status and summary
 */
export function outcomeOf(result: JobResult): Outcome {
  if (typeof result === 'string') {
    return { status: 'succeeded', summary: result };
  }
  if (result === undefined) return { status: 'succeeded', summary: null };
  return {
    status: result.failed === true ? 'failed' : 'succeeded',
    summary: result.summary,
  };
}

/**
 * When a job is due: by its own rule, or by its schedule's.
 * @param job - the job
 * @param runs - its runs that ended, the newest first
 * @param startedAt - when its process started, in unix milliseconds
 * @param now - the current instant, in unix milliseconds
 * @returns when it is due, in unix milliseconds; null when it never is
 */
export function dueOf(
  job: JobDefinition,
  runs: readonly JobRunView[],
  startedAt: number,
  now: number,
): number | null {
  if (job.dueAt !== undefined) return job.dueAt({ runs, startedAt, now });
  return nextRunAt(job.schedule ?? null, runs, startedAt);
}

/**
 * A job's last runs that ended, the newest first.
 * @param store - the store
 * @param job - the job
 * @returns them
 */
export function endedRuns(store: MonitorStore, job: string): JobRunView[] {
  const ended: JobRunView[] = [];
  for (const run of store.jobs.runsOf(job, 25)) {
    if (run.status !== 'running') ended.push(run);
  }
  return ended;
}

/**
 * The jobs by id, refused when two share an id or a schedule cannot be read.
 * @param jobs - the jobs
 * @returns them, by id
 */
export function checkedJobs(
  jobs: readonly JobDefinition[],
): Map<string, JobDefinition> {
  const byId = new Map<string, JobDefinition>();
  for (const job of jobs) {
    if (byId.has(job.id)) throw new Error(`two jobs are named "${job.id}"`);
    const problem =
      job.schedule === undefined ? null : scheduleProblem(job.schedule);
    if (problem !== null) throw new Error(`job "${job.id}": ${problem}`);
    byId.set(job.id, job);
  }
  return byId;
}

/**
 * What the store keeps of each job.
 * @param jobs - the jobs
 * @returns their declarations, in order
 */
export function declarationsOf(jobs: readonly JobDefinition[]): DeclaredJob[] {
  const declared: DeclaredJob[] = [];
  for (const job of jobs) {
    declared.push({
      id: job.id,
      title: job.title,
      what: job.what,
      schedule: job.schedule ?? null,
      atStart: job.atStart ?? false,
      startable: job.startable ?? true,
      confirm: job.confirm ?? null,
    });
  }
  return declared;
}

/**
 * Wait, or less once the runner stops.
 * @param ms - how long, in milliseconds
 * @param signal - aborted when the runner stops
 */
export async function pause(ms: number, signal: AbortSignal): Promise<void> {
  try {
    await sleep(Math.max(0, ms), undefined, { signal });
  } catch {
    // Stopped: the loop ends.
  }
}

/**
 * Write to the store, going on when it fails: a run that could not be written
 * is a page that says less, not a reason to stop the work.
 * @param write - the write
 */
export function attempt(write: () => void): void {
  try {
    write();
  } catch {
    // Written next time, or never: the work goes on.
  }
}

/**
 * An error's message.
 * @param error - what was thrown
 * @returns its message
 */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
