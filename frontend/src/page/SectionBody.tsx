import { Spinner } from '@blueprintjs/core';
import type { ReactNode } from 'react';

import { DataPanel } from '../DataPanel.tsx';
import { HealthChecks } from '../HealthChecks.tsx';
import { HostPanel } from '../HostPanel.tsx';
import { ProcessesTable } from '../ProcessesTable.tsx';
import { AccessPanel } from '../access/AccessPanel.tsx';
import type { MonitorClient } from '../apiClient.ts';
import { JobsTable } from '../jobs/JobsTable.tsx';
import { LogsViewer } from '../logs/LogsViewer.tsx';
import { RequestsPanel } from '../requests/RequestsPanel.tsx';
import type { RequestPicture } from '../requests/requestCells.tsx';
import type { MonitorStatus } from '../types.ts';
import { UsagePanel } from '../usage/UsagePanel.tsx';

import type { MonitorSection } from './sections.ts';

/**
 * What a section of the monitor is drawn from.
 */
export interface SectionBodyProps {
  section: MonitorSection;
  client: MonitorClient;
  apiBasePath: string;
  fetcher: typeof fetch | undefined;
  canManageAccess: boolean;
  /**
   * What the server last answered, for the sections drawn from the status.
   */
  status: MonitorStatus | undefined;
  /**
   * Why the status was not read: no spinner is shown then.
   */
  statusError: string | undefined;
  onStart: ((id: string) => void) | undefined;
  renderRequestPicture: RequestPicture | undefined;
  /**
   * The host's own panel of the section, if any.
   */
  panel: ReactNode;
}

/**
 * The section on show, with the host's own panel of it: under the machine in
 * the overview, below the section in the others.
 * @param props - See {@link SectionBodyProps}.
 * @returns The section.
 */
export function SectionBody(props: SectionBodyProps) {
  return (
    <>
      <SharedSection {...props} />
      {props.section !== 'overview' && props.panel}
    </>
  );
}

/**
 * The shared part of a section: the requests, the usage, the access rules and the logs read
 * their own data; the others are drawn from the status.
 * @param props - See {@link SectionBodyProps}.
 * @returns The section.
 */
function SharedSection(props: SectionBodyProps) {
  const {
    section,
    client,
    apiBasePath,
    fetcher,
    canManageAccess,
    status,
    statusError,
    onStart,
    renderRequestPicture,
    panel,
  } = props;
  if (section === 'requests') {
    return (
      <RequestsPanel
        client={client}
        renderRequestPicture={renderRequestPicture}
      />
    );
  }
  if (section === 'usage') return <UsagePanel client={client} />;
  if (section === 'access') {
    return <AccessPanel client={client} canManage={canManageAccess} />;
  }
  if (section === 'logs') {
    return (
      <section className="monitor-panel" aria-labelledby="monitor-logs">
        <h2 id="monitor-logs">Logs</h2>
        <LogsViewer apiBasePath={apiBasePath} fetcher={fetcher} />
      </section>
    );
  }
  if (status === undefined) {
    return statusError === undefined ? <Spinner size={24} /> : null;
  }
  return (
    <StatusSection
      section={section}
      status={status}
      onStart={onStart}
      panel={panel}
    />
  );
}

/**
 * The overview, the jobs or the processes, from one status.
 * @param props - The section and the status.
 * @param props.section - Which one is on show.
 * @param props.status - What the server last answered.
 * @param props.onStart - Asks for a job, for a reader allowed to.
 * @param props.panel - The host's own panel of the overview, if any.
 * @returns The section.
 */
function StatusSection(props: {
  section: MonitorSection;
  status: MonitorStatus;
  onStart: ((id: string) => void) | undefined;
  panel: ReactNode;
}) {
  const { section, status, onStart, panel } = props;
  if (section === 'jobs') {
    return (
      <section className="monitor-panel" aria-labelledby="monitor-jobs">
        <h2 id="monitor-jobs">Jobs</h2>
        <JobsTable jobs={status.jobs} now={status.readAt} onStart={onStart} />
      </section>
    );
  }
  if (section === 'processes') {
    return (
      <section className="monitor-panel" aria-labelledby="monitor-processes">
        <h2 id="monitor-processes">Processes</h2>
        <ProcessesTable processes={status.processes} now={status.readAt} />
      </section>
    );
  }
  const machine = (
    <section className="monitor-panel" aria-labelledby="monitor-machine">
      <h2 id="monitor-machine">Machine</h2>
      <HostPanel host={status.host} />
    </section>
  );
  return (
    <div className="monitor-grid">
      <div className="monitor-column">
        <section className="monitor-panel" aria-labelledby="monitor-health">
          <h2 id="monitor-health">Health</h2>
          <HealthChecks checks={status.checks} />
        </section>
        {status.data !== undefined && (
          <section className="monitor-panel" aria-labelledby="monitor-data">
            <h2 id="monitor-data">Data</h2>
            <DataPanel data={status.data} now={status.readAt} />
          </section>
        )}
      </div>
      {panel === undefined ? (
        machine
      ) : (
        <div className="monitor-column">
          {machine}
          {panel}
        </div>
      )}
    </div>
  );
}
