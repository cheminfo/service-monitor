import { Button, Callout, Tab, Tabs } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';

import { createMonitorClient } from '../apiClient.ts';
import type { RequestPicture } from '../requests/requestCells.tsx';

import { HostSectionBody } from './HostSectionBody.tsx';
import { ReadingNote } from './ReadingNote.tsx';
import { SectionBody } from './SectionBody.tsx';
import type { HostSection } from './hostSections.ts';
import type { MonitorSection } from './sections.ts';
import {
  DEFAULT_MONITOR_SECTIONS,
  MONITOR_SECTIONS,
  isMonitorSection,
  readsStatus as sectionReadsStatus,
} from './sections.ts';
import { useMonitorStatus } from './useMonitorStatus.ts';

const NO_HOST_SECTIONS: readonly never[] = [];

/**
 * Where the monitor's routes are, and which section is on show. `HostId` is
 * the id of the host's own sections, read from `hostSections`.
 */
export interface ServiceMonitorProps<HostId extends string = never> {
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
  section?: MonitorSection | NoInfer<HostId>;
  /**
   * Told which section a tab asks for.
   * @default undefined
   */
  onSectionChange?: (section: MonitorSection | NoInfer<HostId>) => void;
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
   * The host's own tabs, after the shared ones, in this order.
   * @default [] — the shared tabs alone
   */
  hostSections?: ReadonlyArray<HostSection<HostId>>;
  /**
   * The host's own panels, by the shared section each is added to: under the
   * machine in the overview, below the section in the others.
   * @default {} — the shared panels alone
   */
  sectionPanels?: Readonly<Partial<Record<MonitorSection, ReactNode>>>;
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
 * process, what every process logged, then the host's own. The status is read
 * again every ten seconds while it is on show; the other sections read their
 * own.
 * @param props - See {@link ServiceMonitorProps}.
 * @returns The monitor.
 */
export function ServiceMonitor<HostId extends string = never>(
  props: ServiceMonitorProps<HostId>,
) {
  const {
    apiBasePath,
    fetcher,
    onSectionChange,
    refreshMs = 10_000,
    canStartJobs = false,
    sections = DEFAULT_MONITOR_SECTIONS,
    hostSections = NO_HOST_SECTIONS,
    sectionPanels = {},
    canManageAccess = false,
    renderRequestPicture,
  } = props;
  const [ownSection, setOwnSection] = useState<MonitorSection | HostId>(
    'overview',
  );
  const [startError, setStartError] = useState<string>();
  const section = props.section ?? ownSection;
  const offered = useMemo(() => {
    const kept: Array<{ id: MonitorSection | HostId; title: string }> = [];
    for (const one of MONITOR_SECTIONS) {
      if (sections.includes(one.id)) kept.push(one);
    }
    for (const one of hostSections) kept.push(one);
    return kept;
  }, [sections, hostSections]);
  const client = useMemo(
    () => createMonitorClient(apiBasePath, fetcher),
    [apiBasePath, fetcher],
  );
  const hostSection = hostSections.find((one) => one.id === section);
  const readsStatus = isMonitorSection(section) && sectionReadsStatus(section);
  const { status, error, reload } = useMonitorStatus(client, {
    enabled: readsStatus,
    refreshMs,
  });
  const reloadShown = readsStatus ? reload : hostSection?.reading?.reload;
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
            const next = id as MonitorSection | HostId;
            setOwnSection(next);
            onSectionChange?.(next);
          }}
        >
          {offered.map(({ id, title }) => (
            <Tab key={id} id={id} title={title} />
          ))}
        </Tabs>
        {reloadShown !== undefined && (
          <Button icon="refresh" text="Refresh" onClick={() => reloadShown()} />
        )}
      </div>
      {readsStatus && (
        <ReadingNote
          subject="The status"
          readAt={status?.readAt}
          error={error}
          details={` from ${status?.host.hostname}; read again every ${Math.round(refreshMs / 1000)} s`}
        />
      )}
      {section === 'jobs' && startError !== undefined && (
        <Callout intent="danger" icon="error" title="The job was not asked for">
          {startError}
        </Callout>
      )}
      {isMonitorSection(section) && (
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
          panel={sectionPanels[section]}
        />
      )}
      {hostSection !== undefined && <HostSectionBody section={hostSection} />}
    </div>
  );
}
