import type { FastifyInstance, FastifyRequest } from 'fastify';

import { hashToken } from '../access/accessToken.ts';
import type { HealthProcess, ServerHealth } from '../healthTypes.ts';
import type { HostReader } from '../host/hostMetrics.ts';
import type { StoreSource } from '../plugin.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import { storeOpener } from '../store/storeOpener.ts';
import type { HealthCheck, MonitorStatus, RequestCounts } from '../types.ts';

import type { MonitorStatusOptions } from './status.ts';
import { readMonitorStatus } from './status.ts';

const HOUR = 3_600_000;

/**
 * Where `registerServerHealth` reads the server, and the token that asks.
 */
export interface ServerHealthOptions extends MonitorStatusOptions {
  store: StoreSource;
  /**
   * The token that reads the health and nothing else, `MONITOR_TOKEN`, sent as
   * `Authorization: Bearer <token>`.
   * @default undefined — no token is taken
   */
  token?: string;
}

/**
 * Register `GET /health`, the one address that tells how a server is doing.
 *
 * - Without a token it answers `{ "status": "ok" }`, for the probe of a
 *   container. It reads nothing, so a slow store never fails a probe.
 * - With the token it answers the processor, the memory, the disk, the
 *   processes and how many requests were answered.
 * - With another token, or when none is set, it answers 401.
 * - With the token it answers 200 whatever it finds: `status` says whether
 *   something is wrong.
 * - Register it at the root, outside the scope `guardAccess` judges.
 * @param fastify - the server
 * @param options - the store, the token, and what is expected of the service
 */
export function registerServerHealth(
  fastify: FastifyInstance,
  options: ServerHealthOptions,
): void {
  const { store: source, token: secret, ...status } = options;
  const token = secret?.trim();
  const store = storeOpener(source);
  const reader: HostReader = {};
  fastify.get(
    '/health',
    {
      logLevel: 'silent',
      schema: documented({
        summary: 'The health of the server',
        description:
          'Answers `{ "status": "ok" }` to everyone. With the `MONITOR_TOKEN` as `Authorization: Bearer <token>`, it adds the processor, the memory, the disk, the processes, what the data directory holds, and how many requests were answered over the last hour and the last day. The processor share is measured since the previous reading with the token.',
      }),
    },
    async (request, reply): Promise<ServerHealth | { status: 'ok' }> => {
      reply.header('cache-control', 'no-store');
      if (request.headers.authorization === undefined) {
        reply.header('access-control-allow-origin', '*');
        return { status: 'ok' };
      }
      if (!token || !(await isBearer(request, token))) {
        return reply.code(401).header('www-authenticate', 'Bearer').send({
          statusCode: 401,
          error: 'Unauthorized',
          message:
            'This is not the MONITOR_TOKEN of this service. Send it as Authorization: Bearer <token>.',
        });
      }
      const opened = await store();
      return healthOf(opened, await readMonitorStatus(opened, status, reader));
    },
  );
}

/**
 * Whether a request carries the token. The hashes are compared, so the time it
 * takes says nothing of the token.
 * @param request - the request
 * @param token - the token
 * @returns whether it does
 */
async function isBearer(
  request: FastifyRequest,
  token: string,
): Promise<boolean> {
  const { authorization = '' } = request.headers;
  const given = /^Bearer +(?<given>\S+)$/i.exec(authorization)?.groups?.given;
  if (given === undefined) return false;
  return (await hashToken(given)) === (await hashToken(token));
}

/**
 * The part of a status a script may read.
 * @param store - the store the requests are counted in
 * @param status - the status
 * @returns the health
 */
function healthOf(store: MonitorStore, status: MonitorStatus): ServerHealth {
  const { readAt, checks, host, data } = status;
  const processes = new Array<HealthProcess>(status.processes.length);
  for (const [index, view] of status.processes.entries()) {
    const { activity, hostname, ...process } = view;
    processes[index] = process;
  }
  return {
    readAt,
    status: worstOf(checks),
    checks,
    host,
    ...(data !== undefined && { data }),
    processes,
    requests: {
      lastHour: requestsSince(store, readAt - HOUR, readAt),
      lastDay: requestsSince(store, readAt - 24 * HOUR, readAt),
    },
  };
}

/**
 * What was asked over a period, in whole hours.
 * @param store - the store
 * @param from - its start, in unix milliseconds
 * @param to - its end, in unix milliseconds
 * @returns the counts
 */
function requestsSince(
  store: MonitorStore,
  from: number,
  to: number,
): RequestCounts {
  const period = statsPeriod({ from, to, bucket: 'hour' }, to);
  return store.requests.stats(period).totals;
}

/**
 * The worst level of the checks.
 * @param checks - the checks, the worst first
 * @returns the level; `ok` for one that only informs
 */
function worstOf(checks: readonly HealthCheck[]): ServerHealth['status'] {
  const level = checks[0]?.level;
  return level === 'error' || level === 'warning' ? level : 'ok';
}
