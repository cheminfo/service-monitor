/**
 * The jobs a service runs in the background, as the routes answer them. The
 * frontend package holds the same file, as it holds `types.ts`.
 */

/**
 * When a job runs by itself: again a while after its last run, or every day
 * at the same time. A job without one runs only when asked for, or at start.
 */
export type JobSchedule = JobEvery | JobDaily;

/**
 * Again a while after the last run that succeeded.
 */
export interface JobEvery {
  /**
   * How long after the last run that succeeded it runs again, in
   * milliseconds.
   */
  everyMs: number;
  /**
   * How long after a run that failed it is tried again, in milliseconds,
   * doubled at each further failure and never longer than `everyMs`.
   * @default the shorter of an hour and `everyMs`
   */
  retryMs?: number;
  /**
   * How long after its process starts a job that never ran waits, in
   * milliseconds, so a deployment is not met by its heaviest job at once.
   * @default 0
   */
  firstDelayMs?: number;
}

/**
 * Every day at the same time.
 */
export interface JobDaily {
  /**
   * The time of day, `HH:MM` in UTC. A day missed, the process down at that
   * time, is run as soon as the process is back.
   */
  dailyAt: string;
  /**
   * How long after a run that failed it is tried again, in milliseconds,
   * doubled at each further failure and never longer than a day.
   * @default an hour
   */
  retryMs?: number;
}

/**
 * What started a run: the schedule, an operator, or the start of its process.
 */
export type JobTrigger = 'schedule' | 'request' | 'start';

/**
 * How a run went. A run its process never finished, killed or restarted
 * meanwhile, is `interrupted`.
 */
export type JobRunStatus = 'running' | 'succeeded' | 'failed' | 'interrupted';

/**
 * One run of a job.
 */
export interface JobRunView {
  /**
   * Grows with every run, whichever job it is.
   */
  id: number;
  trigger: JobTrigger;
  /**
   * Who asked for it; null when nobody did, or the host does not say.
   */
  requestedBy: string | null;
  /**
   * Unix milliseconds.
   */
  startedAt: number;
  /**
   * Unix milliseconds; null while it runs.
   */
  finishedAt: number | null;
  status: JobRunStatus;
  /**
   * One line: what it did, or why it failed; while it runs, the last line of
   * progress it gave.
   */
  summary: string | null;
}

/**
 * A job, as a reader sees it.
 */
export interface JobView {
  /**
   * Stable: what an operator's request names.
   */
  id: string;
  /**
   * The process that runs it: `sync`, `scheduler`, `server`, …
   */
  role: string;
  /**
   * What is done, as a button would say it: `Sync with COD`.
   */
  title: string;
  /**
   * One sentence: what it reads and writes.
   */
  what: string;
  /**
   * When it runs by itself; null when only on request or at start.
   */
  schedule: JobSchedule | null;
  /**
   * Whether it runs each time its process starts.
   */
  atStart: boolean;
  /**
   * Whether an operator may start it.
   */
  startable: boolean;
  /**
   * What is asked before an operator starts it, when it is long enough to be
   * asked about; null when it starts at once.
   */
  confirm: string | null;
  /**
   * When its process last declared it, in unix milliseconds.
   */
  declaredAt: number;
  /**
   * When it starts by itself next, in unix milliseconds; null when it will
   * not.
   */
  nextAt: number | null;
  /**
   * When an operator asked for it, until its process takes the request, in
   * unix milliseconds.
   */
  requestedAt: number | null;
  requestedBy: string | null;
  /**
   * The run going on; null when none is.
   */
  running: JobRunView | null;
  /**
   * The last run that ended; null when it never ran.
   */
  last: JobRunView | null;
}

/**
 * What `GET /jobs` answers.
 */
export interface JobsResponse {
  /**
   * Unix milliseconds, so every age is measured from one instant.
   */
  readAt: number;
  /**
   * Every job, by process, in the order each process declared them.
   */
  jobs: JobView[];
}

/**
 * What `POST /jobs/:id` answers.
 */
export interface JobRequestResponse {
  /**
   * When it was asked for, in unix milliseconds: the first time, when it was
   * asked for again before its process took it.
   */
  requestedAt: number;
}
