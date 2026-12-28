import type { ServiceMonitorProps } from '../page/ServiceMonitor.tsx';
import { ServiceMonitor } from '../page/ServiceMonitor.tsx';
import type { MonitorSection } from '../page/sections.ts';
import { ALL_MONITOR_SECTIONS } from '../page/sections.ts';

import { shownSection } from './shownSection.ts';

/**
 * What the System page of a site needs, as the address carries it. `HostId` is
 * the id of the host's own sections, read from `hostSections`.
 */
export interface OperatorMonitorProps<
  HostId extends string = never,
> extends Omit<ServiceMonitorProps<HostId>, 'section' | 'onSectionChange'> {
  /**
   * The section the address names: the overview when it names none, or one this
   * page does not offer.
   * @default undefined — the overview
   */
  section?: string | null;
  /**
   * Told the section a tab asks for, `null` for the overview, which an address
   * leaves out. Given, the address owns the section; left out, the tabs keep it
   * themselves.
   * @default undefined — the tabs keep the section
   */
  onSection?: (section: MonitorSection | NoInfer<HostId> | null) => void;
  /**
   * Whether the signed-in account may write: it shows the Run now buttons and
   * the controls of the access rules, unless `canStartJobs` or
   * `canManageAccess` says otherwise. The host's guards decide what is done.
   * @default false
   */
  mayWrite?: boolean;
  /**
   * Whether the reader may run a job now.
   * @default mayWrite
   */
  canStartJobs?: boolean;
  /**
   * Whether the reader may change the access rules.
   * @default mayWrite
   */
  canManageAccess?: boolean;
  /**
   * The sections offered, shown in the order of the tabs of every site.
   * @default ALL_MONITOR_SECTIONS — the seven shared sections
   */
  sections?: readonly MonitorSection[];
  /**
   * The class of the box the page sits in, for the layout the site gives its
   * own pages.
   * @default undefined — no class
   */
  className?: string;
}

/**
 * The System page of a site, with the conventions the whole family keeps: all
 * seven sections, the address naming the section (the overview is the address
 * with none), and the account's role deciding whether the buttons that change
 * something are shown. Draw it where the reader is already signed in.
 * @param props - See {@link OperatorMonitorProps}.
 * @returns The System page.
 */
export function OperatorMonitor<HostId extends string = never>(
  props: OperatorMonitorProps<HostId>,
) {
  const {
    section,
    onSection,
    mayWrite = false,
    canStartJobs = mayWrite,
    canManageAccess = mayWrite,
    sections = ALL_MONITOR_SECTIONS,
    hostSections,
    className,
    ...monitor
  } = props;

  return (
    <div className={className} data-testid="system-page">
      <ServiceMonitor
        {...monitor}
        sections={sections}
        hostSections={hostSections}
        canStartJobs={canStartJobs}
        canManageAccess={canManageAccess}
        section={
          onSection === undefined
            ? undefined
            : shownSection(section, sections, hostSections)
        }
        onSectionChange={
          onSection === undefined
            ? undefined
            : (next) => {
                onSection(next === 'overview' ? null : next);
              }
        }
      />
    </div>
  );
}
