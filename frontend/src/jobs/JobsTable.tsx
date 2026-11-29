import { Button, Tag } from '@blueprintjs/core';
import { formatDuration, formatRelativeTime } from 'react-cheminfo/core';
import { ConfirmButton } from 'react-cheminfo/ui';

import type { JobRunView, JobView } from '../types.ts';

import { RUN_TAGS, scheduleWords } from './jobWords.ts';

/**
 * The jobs, and who may start them.
 */
export interface JobsTableProps {
  /**
   * Every job, in the order shown.
   */
  jobs: readonly JobView[];
  /**
   * When they were read, so every age is measured from it.
   */
  now: number;
  /**
   * Asks for a job, for a reader allowed to start one.
   * @default undefined — no job can be started from the table
   */
  onStart?: (id: string) => void;
}

/**
 * Every job the processes run: what it does, which process runs it, when it
 * runs by itself, how its last run went, and when it runs next, or what it
 * is doing now. A reader allowed to has a button under each job's name to run
 * it now, which asks first for a job long enough to be asked about: under the
 * name, it stays in view on a phone, where the table scrolls sideways.
 * @param props - See {@link JobsTableProps}.
 * @returns The table.
 */
export function JobsTable(props: JobsTableProps) {
  const { jobs, now, onStart } = props;
  if (jobs.length === 0) {
    return <p className="monitor-note">No process runs jobs yet.</p>;
  }
  return (
    <div className="monitor-scroll">
      <table className="monitor-table" data-testid="monitor-jobs">
        <thead>
          <tr>
            <th>Job</th>
            <th>Runs in</th>
            <th>When</th>
            <th>Last run</th>
            <th>Next</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id} data-testid={`monitor-job-${job.id}`}>
              <td>
                <strong>{job.title}</strong>
                <div className="monitor-faint">{job.what}</div>
                {onStart !== undefined && job.startable && (
                  <div className="monitor-job__action">
                    <RunNow job={job} onStart={onStart} />
                  </div>
                )}
              </td>
              <td>{job.role}</td>
              <td>{scheduleWords(job)}</td>
              <td>
                <LastRun run={job.last} now={now} />
              </td>
              <td>
                <NextRun job={job} now={now} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LastRun(props: { run: JobRunView | null; now: number }) {
  const { run, now } = props;
  if (run === null) return <span className="monitor-faint">Never</span>;
  const tag = RUN_TAGS[run.status];
  const endedAt = run.finishedAt ?? run.startedAt;
  return (
    <>
      <Tag minimal intent={tag.intent}>
        {tag.text}
      </Tag>
      <div className="monitor-faint">
        {formatRelativeTime(endedAt, { now })}, took{' '}
        {formatDuration(endedAt - run.startedAt)}
        {run.requestedBy === null ? '' : `, asked by ${run.requestedBy}`}
      </div>
      {run.summary !== null && (
        <div className="monitor-job__summary" title={run.summary}>
          {run.summary}
        </div>
      )}
    </>
  );
}

function NextRun(props: { job: JobView; now: number }) {
  const { job, now } = props;
  if (job.running !== null) {
    return (
      <>
        <Tag minimal intent="primary">
          Running
        </Tag>
        <div className="monitor-faint">
          for {formatDuration(now - job.running.startedAt)}
        </div>
        {job.running.summary !== null && (
          <div className="monitor-job__summary" title={job.running.summary}>
            {job.running.summary}
          </div>
        )}
      </>
    );
  }
  if (job.requestedAt !== null) {
    return (
      <>
        <Tag minimal intent="primary">
          Asked for
        </Tag>
        <div className="monitor-faint">
          {formatRelativeTime(job.requestedAt, { now })}
          {job.requestedBy === null ? '' : ` by ${job.requestedBy}`}; starts
          once {job.role} is free
        </div>
      </>
    );
  }
  if (job.nextAt === null) return <span className="monitor-faint">—</span>;
  return (
    <span>
      {job.nextAt <= now ? 'Due now' : formatRelativeTime(job.nextAt, { now })}
    </span>
  );
}

function RunNow(props: { job: JobView; onStart: (id: string) => void }) {
  const { job, onStart } = props;
  const isBusy = job.running !== null || job.requestedAt !== null;
  const start = () => onStart(job.id);
  if (job.confirm === null) {
    return (
      <Button
        size="small"
        icon="play"
        text="Run now"
        disabled={isBusy}
        onClick={start}
      />
    );
  }
  return (
    <ConfirmButton
      size="small"
      icon="play"
      text="Run now"
      intent="warning"
      disabled={isBusy}
      question={job.confirm}
      confirmLabel={job.title}
      onConfirm={start}
    />
  );
}
