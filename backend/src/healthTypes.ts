import type { RequestCounts } from './requestTypes.ts';
import type {
  DataUsage,
  HealthCheck,
  HostMetrics,
  ProcessView,
} from './types.ts';

/**
 * What the health route answers: the state of the server, without the lines,
 * the addresses or the activity of anyone.
 */
export interface ServerHealth {
  /**
   * Unix milliseconds.
   */
  readAt: number;
  /**
   * The worst level of the checks: `error`, `warning`, or `ok` when nothing
   * is wrong.
   */
  status: 'ok' | 'warning' | 'error';
  /**
   * The judgements, the worst first.
   */
  checks: HealthCheck[];
  /**
   * The processor, the memory and the data volume.
   */
  host: HostMetrics;
  /**
   * What the data directory holds; absent when the host names none, or while it is first measured.
   */
  data?: DataUsage;
  processes: HealthProcess[];
  requests: {
    /**
     * Since the start of the previous hour.
     */
    lastHour: RequestCounts;
    /**
     * Since the start of the hour 24 hours ago.
     */
    lastDay: RequestCounts;
  };
}

/**
 * A process, without what it says it is doing.
 */
export type HealthProcess = Omit<ProcessView, 'activity' | 'hostname'>;
