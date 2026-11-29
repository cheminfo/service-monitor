import type { Heartbeat } from '../heartbeat.ts';
import type { JobRunView, JobSchedule, JobTrigger } from '../jobTypes.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

/**
 * What a job's `run` is given.
 */
export interface JobContext {
  /**
   * What started this run: the schedule, an operator, or the start of the
   * process, so a job may do more when it is asked for.
   */
  trigger: JobTrigger;
  /**
   * Who asked for it; null when nobody did, or the host does not say.
   */
  requestedBy: string | null;
  /**
   * Aborted when the runner stops: a job that can stop between two steps
   * should, and throw.
   */
  signal: AbortSignal;
  /**
   * Say how far it has come, in one line: shown with its process, and kept as
   * the run's summary until it ends.
   */
  progress: (line: string) => void;
}

/**
 * What a run resolves with: the line it is remembered by, or that line and
 * whether it failed, for a job that went through but did not do all it
 * should.
 */
export type JobResult =
  string | undefined | void | { summary: string; failed?: boolean };

/**
 * What a job's own rule of when it is due reads.
 */
export interface DueContext {
  /**
   * Its runs that ended, the newest first.
   */
  runs: readonly JobRunView[];
  /**
   * When its process started, in unix milliseconds.
   */
  startedAt: number;
  /**
   * The current instant, in unix milliseconds.
   */
  now: number;
}

/**
 * A job a process runs.
 */
export interface JobDefinition {
  /**
   * Stable and unique across the service: what a request names, and what
   * its runs are kept under.
   */
  id: string;
  /**
   * What is done, as a button would say it: `Sync with COD`.
   */
  title: string;
  /**
   * One sentence: what it reads and writes.
   */
  what: string;
  /**
   * When it runs by itself.
   * @default undefined — only when asked for, or at start
   */
  schedule?: JobSchedule;
  /**
   * Whether it runs each time the process starts, before anything else.
   * @default false
   */
  atStart?: boolean;
  /**
   * Whether an operator may start it.
   * @default true
   */
  startable?: boolean;
  /**
   * What is asked before an operator starts it, for a job long enough to be
   * asked about.
   * @default undefined — it starts at once
   */
  confirm?: string;
  /**
   * When it is due, for a job that keeps its own rule; its schedule then only
   * says when, in words.
   * @default the schedule's rule (see `nextRunAt`)
   */
  dueAt?: (context: DueContext) => number | null;
  /**
   * Do the work. A run that throws failed, its summary the error's message.
   */
  run: (context: JobContext) => Promise<JobResult>;
}

/**
 * Where the runner says what it does: a pino logger, or the console.
 */
export interface JobLogger {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
}

/**
 * What a process runs, and where it reports.
 */
export interface JobRunnerOptions {
  /**
   * The store, or its opening.
   */
  store: MonitorStore | Promise<MonitorStore>;
  /**
   * The process: `sync`, `scheduler`, `server`, …
   */
  role: string;
  /**
   * What it runs, in the order the page lists them.
   */
  jobs: readonly JobDefinition[];
  /**
   * The process's heartbeat, whose activity the runner keeps: the job
   * running and its progress, or the next one due.
   * @default undefined
   */
  heartbeat?: Heartbeat;
  /**
   * @default undefined — nothing is said
   */
  logger?: JobLogger;
  /**
   * How often a runner waiting looks for a request, in milliseconds.
   * @default 5000
   */
  pollMs?: number;
}

/**
 * A runner started.
 */
export interface JobRunner {
  /**
   * Settles once the runner stopped.
   */
  done: Promise<void>;
  /**
   * Start nothing more, tell the job running to stop, and wait for it.
   */
  stop: () => Promise<void>;
}
