import { hostname } from 'node:os';

import type { Heartbeat } from '../heartbeat.ts';
import type { JobTrigger } from '../jobTypes.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import type {
  JobDefinition,
  JobRunner,
  JobRunnerOptions,
} from './jobDefinition.ts';
import type { Outcome } from './runHelpers.ts';
import {
  attempt,
  checkedJobs,
  declarationsOf,
  dueOf,
  endedRuns,
  messageOf,
  outcomeOf,
  pause,
} from './runHelpers.ts';

/**
 * Run a process's jobs, one at a time: those that run at start first, then,
 * for as long as the process runs, every job an operator asks for, the
 * oldest request first, and every job whose schedule makes it due. Every run
 * is kept with how it went, every job with when it runs next, and the
 * heartbeat with what the process is doing.
 * @param options - the store, the process, its jobs and where it reports
 * @returns the runner
 * @throws {Error} When two jobs share an id, or a schedule cannot be read.
 */
export function startJobRunner(options: JobRunnerOptions): JobRunner {
  const { role, jobs, heartbeat, logger, pollMs = 5000 } = options;
  const byId = checkedJobs(jobs);
  const controller = new AbortController();
  const { signal } = controller;
  const startedAt = Date.now();
  const where = { hostname: hostname(), pid: process.pid };
  const nextWritten = new Map<string, number | null>();

  const report = (activity: Heartbeat['activity']) => {
    if (heartbeat === undefined) return;
    heartbeat.activity = activity;
    heartbeat.beat();
  };

  const runOne = async (
    store: MonitorStore,
    job: JobDefinition,
    trigger: JobTrigger,
    requestedBy: string | null,
  ) => {
    const runAt = Date.now();
    const runId = store.jobs.startRun(
      job.id,
      { trigger, requestedBy, ...where },
      runAt,
    );
    report({ state: 'working', job: job.id, startedAt: runAt, progress: null });
    let writtenAt = 0;
    const progress = (line: string) => {
      if (heartbeat !== undefined) heartbeat.activity.progress = line;
      const now = Date.now();
      if (now - writtenAt < 1000) return;
      writtenAt = now;
      attempt(() => store.jobs.progress(runId, line));
    };
    let outcome: Outcome;
    try {
      outcome = outcomeOf(
        await job.run({ trigger, requestedBy, signal, progress }),
      );
    } catch (error: unknown) {
      outcome = {
        status: signal.aborted ? 'interrupted' : 'failed',
        summary: messageOf(error),
      };
    }
    attempt(() =>
      store.jobs.finishRun(runId, outcome.status, outcome.summary, Date.now()),
    );
    const said = `${job.title}: ${outcome.status}${outcome.summary === null ? '' : `, ${outcome.summary}`}`;
    if (outcome.status === 'succeeded') logger?.info(said);
    else if (outcome.status === 'failed') logger?.error(said);
    else logger?.warn(said);
  };

  // When each job is due, written where it changed; the soonest returned.
  const schedule = (store: MonitorStore, now: number) => {
    let soonest: { job: JobDefinition; at: number } | undefined;
    for (const job of jobs) {
      const at = dueOf(job, endedRuns(store, job.id), startedAt, now);
      if (nextWritten.get(job.id) !== at) {
        store.jobs.setNextAt(job.id, at);
        nextWritten.set(job.id, at);
      }
      if (at !== null && (soonest === undefined || at < soonest.at)) {
        soonest = { job, at };
      }
    }
    return soonest;
  };

  const loop = async (store: MonitorStore) => {
    for (const job of jobs) {
      if (signal.aborted) return;
      // eslint-disable-next-line no-await-in-loop -- one job at a time
      if (job.atStart) await runOne(store, job, 'start', null);
    }
    while (!signal.aborted) {
      try {
        const request = store.jobs.takeRequest(role);
        const asked = request === undefined ? undefined : byId.get(request.id);
        const now = Date.now();
        const due = request === undefined ? schedule(store, now) : undefined;
        if (request !== undefined) {
          if (asked !== undefined) {
            // eslint-disable-next-line no-await-in-loop -- one job at a time
            await runOne(store, asked, 'request', request.requestedBy);
          }
        } else if (due !== undefined && due.at <= now) {
          // eslint-disable-next-line no-await-in-loop -- one job at a time
          await runOne(store, due.job, 'schedule', null);
        } else {
          report({
            state: 'waiting',
            next: due?.job.id ?? null,
            nextAt: due?.at ?? null,
          });
          // eslint-disable-next-line no-await-in-loop -- a look every few seconds
          await pause(Math.min(pollMs, (due?.at ?? Infinity) - now), signal);
        }
      } catch (error: unknown) {
        logger?.error(
          `${role}: the jobs could not be read: ${messageOf(error)}`,
        );
        // eslint-disable-next-line no-await-in-loop -- wait before trying again
        await pause(pollMs, signal);
      }
    }
  };

  const done = (async () => {
    try {
      const store = await options.store;
      store.jobs.declare(role, declarationsOf(jobs), startedAt);
      const interrupted = store.jobs.interruptRunning(role, Date.now());
      if (interrupted > 0) {
        logger?.warn(
          `${role}: ${interrupted} run(s) the previous process left running were interrupted`,
        );
      }
      await loop(store);
    } catch (error: unknown) {
      logger?.error(`${role}: the jobs stopped: ${messageOf(error)}`);
    }
  })();

  return {
    done,
    stop: async () => {
      controller.abort();
      await done;
    },
  };
}
