/**
 * The shared sections of a System page.
 */
export type MonitorSection =
  'overview' | 'requests' | 'usage' | 'access' | 'jobs' | 'processes' | 'logs';

/**
 * The shared sections, in the order the tabs list them on every site. A
 * host's own come after them.
 */
export const MONITOR_SECTIONS: ReadonlyArray<{
  id: MonitorSection;
  title: string;
}> = [
  { id: 'overview', title: 'Overview' },
  { id: 'requests', title: 'Requests' },
  { id: 'usage', title: 'Usage' },
  { id: 'access', title: 'Access' },
  { id: 'jobs', title: 'Jobs' },
  { id: 'processes', title: 'Processes' },
  { id: 'logs', title: 'Logs' },
];

/**
 * The sections a monitor shows when its host names none: the requests,
 * the usage and the access rules only mean something to a host that records requests.
 */
export const DEFAULT_MONITOR_SECTIONS: readonly MonitorSection[] = [
  'overview',
  'jobs',
  'processes',
  'logs',
];

/**
 * Every shared section: what a host offers once it records its requests with
 * `recordRequests`, guards them with `guardAccess` and runs jobs.
 */
export const ALL_MONITOR_SECTIONS: readonly MonitorSection[] = [
  'overview',
  'requests',
  'usage',
  'access',
  'jobs',
  'processes',
  'logs',
];

const STATUS_SECTIONS: ReadonlySet<MonitorSection> = new Set([
  'overview',
  'jobs',
  'processes',
]);

/**
 * Whether a section reads the status, which is then read again every few
 * seconds while it is on show.
 * @param section - the section
 * @returns whether it does
 */
export function readsStatus(section: MonitorSection): boolean {
  return STATUS_SECTIONS.has(section);
}

/**
 * Whether a string names a section, for a page reading it from its address.
 * @param value - the string
 * @returns whether it does
 */
export function isMonitorSection(value: unknown): value is MonitorSection {
  return MONITOR_SECTIONS.some((section) => section.id === value);
}
