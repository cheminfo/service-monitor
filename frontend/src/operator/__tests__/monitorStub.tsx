import type { ServiceMonitorProps } from '../../page/ServiceMonitor.tsx';

import { drawn } from './drawn.ts';

/**
 * A monitor that reads nothing: the page around it is what the tests are
 * about, and the props it is given are what they check.
 * @param props - The props of the monitor.
 * @returns A marker saying which section is on show.
 */
export function ServiceMonitor(props: ServiceMonitorProps<string>) {
  drawn.push(props);
  return <p data-testid="service-monitor">{props.section ?? 'own'}</p>;
}
