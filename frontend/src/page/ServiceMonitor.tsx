import { Button, Callout, Tab, Tabs } from '@blueprintjs/core';
import { useMemo, useState } from 'react';
import { formatRelativeTime } from 'react-cheminfo/core';

import { createMonitorClient } from '../apiClient.ts';
import type { RequestPicture } from '../requests/requestCells.tsx';
import type { MonitorStatus } from '../types.ts';

import { SectionBody } from './SectionBody.tsx';
import type { MonitorSection } from './sections.ts';
import {
  DEFAULT_MONITOR_SECTIONS,
  MONITOR_SECTIONS,
  readsStatus as sectionReadsStatus,
} from './sections.ts';
import { useMonitorStatus } from './useMonitorStatus.ts';

/**
 * Where the monitor's routes are, and which section is on show.
 */
export interface ServiceMonitorProps {
  /**
   * Where the `service-monitor-backend` plugin is mounted, e.g. `/v1/monitor`.
   */
  apiBasePath: string;
  /**
   * The fetch to call, to carry the host's authentication; give the same
   * function at every render, or every render reads the status again.
   * @default globalThis.fetch
   */
  fetcher?: typeof fetch;
  /**
   * The section on show, for a page that keeps it in its address.
   * @default the component's own, from the overview
   */
  section?: MonitorSection;
  /**
   * Told which section a tab asks for.
   * @default undefined
   */
  onSectionChange?: (section: MonitorSection) => void;
  /**
   * How long after an answer the status is read again, in milliseconds.
   * @default 10000
   */
  refreshMs?: number;
  /**
   * Whether the reader may run a job now: the host's guard on
   * `POST /jobs/:id` decides, and this only shows the buttons.
   * @default false
   */
  canStartJobs?: boolean;
  /**
   * The sections offered, shown in the order of `MONITOR_SECTIONS`. Add
   * `requests`, `usage` and `access` on a host that records its requests with
   * `recordRequests` and guards them with `guardAccess`.
   * @default DEFAULT_MONITOR_SECTIONS — the overview, jobs, processes and logs
   */
  sections?: readonly MonitorSection[];
  /**
   * Whether the reader may change the access rules: the host's guard on the
   * routes that change them decides, and this only shows the controls.
   * @default false
   */
  canManageAccess?: boolean;
  /**
   * Draws what a request asked for, such as the molecule it sent, from its
   * `detail`. When given, the latest requests can be shown as a grid of
   * cards, each with its picture.
   * @default undefined — the latest requests are a table
   */
  renderRequestPicture?: RequestPicture;
}

/**
 * The monitor of a service, a tab per section: the health checks and the
 * machine, the requests answered and the access rules, every job, every
 * process, and what every process logged. The status is read again every ten
 * seconds while it is on show; the other sections read their own.
 * @param props - See {@link ServiceMonitorProps}.
 * @returns The monitor.
 */
export function ServiceMonitor(props: ServiceMonitorProps) {
  const {
    apiBasePath,
    fetcher,
    onSectionChange,
    refreshMs = 10_000,
    canStartJobs = false,
    sections = DEFAULT_MONITOR_SECTIONS,
    canManageAccess = false,
    renderRequestPicture,
  } = props;
  const [ownSection, setOwnSection] = useState<MonitorSection>('overview');
  const [startError, setStartError] = useState<string>();
  const section = props.section ?? ownSection;
  const offered = useMemo(() => {
    const kept: Array<(typeof MONITOR_SECTIONS)[number]> = [];
    for (const one of MONITOR_SECTIONS) {
      if (sections.includes(one.id)) kept.push(one);
    }
    return kept;
  }, [sections]);
  const client = useMemo(
    () => createMonitorClient(apiBasePath, fetcher),
    [apiBasePath, fetcher],
  );
  const readsStatus = sectionReadsStatus(section);
  const { status, error, reload } = useMonitorStatus(client, {
    enabled: readsStatus,
    refreshMs,
  });
  const startJob = (id: string) => {
    setStartError(undefined);
    client.startJob(id).then(reload, (error_: unknown) => {
      setStartError(error_ instanceof Error ? error_.message : String(error_));
    });
  };

  return (
    <div className="monitor-page" data-testid="service-monitor">
      <div className="monitor-page__bar">
        <Tabs
          id="monitor-sections"
          selectedTabId={section}
          onChange={(id) => {
            setOwnSection(id as MonitorSection);
            onSectionChange?.(id as MonitorSection);
          }}
        >
          {offered.map(({ id, title }) => (
            <Tab key={id} id={id} title={title} />
          ))}
        </Tabs>
        {readsStatus && (
          <Button icon="refresh" text="Refresh" onClick={reload} />
        )}
      </div>
      {readsStatus && (
        <StatusNote status={status} error={error} refreshMs={refreshMs} />
      )}
      {section === 'jobs' && startError !== undefined && (
        <Callout intent="danger" icon="error" title="The job was not asked for">
          {startError}
        </Callout>
      )}
      <SectionBody
        section={section}
        client={client}
        apiBasePath={apiBasePath}
        fetcher={fetcher}
        canManageAccess={canManageAccess}
        status={status}
        statusError={error}
        onStart={canStartJobs ? startJob : undefined}
        renderRequestPicture={renderRequestPicture}
      />
    </div>
  );
}

/**
 * When the status was read, and why it was not.
 * @param props - The status and its error.
 * @param props.status - What the server last answered, if it did.
 * @param props.error - Why the last reading failed.
 * @param props.refreshMs - How often it is read again.
 * @returns The note.
 */
function StatusNote(props: {
  status: MonitorStatus | undefined;
  error: string | undefined;
  refreshMs: number;
}) {
  const { status, error, refreshMs } = props;
  return (
    <>
      <p className="monitor-note">
        {status === undefined
          ? 'Reading…'
          : `Read ${formatRelativeTime(status.readAt)} from ${status.host.hostname}; read again every ${Math.round(refreshMs / 1000)} s.`}
      </p>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title="The status could not be read"
        >
          {error}
        </Callout>
      )}
    </>
  );
}
