import type { HostSection } from '../page/hostSections.ts';
import type { MonitorSection } from '../page/sections.ts';

/**
 * The section a System page opens on, given what the address names.
 * @param named - What the address names: nothing, the overview, a shared
 *   section or one of the host's own.
 * @param sections - The shared sections the page offers.
 * @param hostSections - The host's own tabs.
 * @returns The section named when the page offers it, else the overview.
 */
export function shownSection<HostId extends string = never>(
  named: string | null | undefined,
  sections: readonly MonitorSection[],
  hostSections: ReadonlyArray<HostSection<HostId>> = [],
): MonitorSection | HostId {
  for (const section of sections) {
    if (section === named) return section;
  }
  for (const hostSection of hostSections) {
    if (hostSection.id === named) return hostSection.id;
  }
  return 'overview';
}
