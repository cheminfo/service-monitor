import type { ServiceMonitorProps } from '../../page/ServiceMonitor.tsx';

/** What every stubbed monitor was drawn with, the latest last. */
export const drawn: Array<ServiceMonitorProps<string>> = [];

/**
 * What the monitor was last drawn with.
 * @returns Its props.
 */
export function lastDrawn(): ServiceMonitorProps<string> {
  const props = drawn.at(-1);
  if (props === undefined) throw new Error('the monitor was never drawn');
  return props;
}
