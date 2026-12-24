import type {
  FastifyInstance,
  FastifyPluginAsync,
  FastifyRequest,
  preHandlerHookHandler,
} from 'fastify';

import { registerAccessRoutes } from './access/accessRoutes.ts';
import type { MonitorStatusOptions } from './health/status.ts';
import { readMonitorStatus } from './health/status.ts';
import { readHostMetrics } from './host/hostMetrics.ts';
import { registerJobRoutes } from './jobs/jobRoutes.ts';
import { registerLogRoutes } from './logs/logRoutes.ts';
import { schedulePruning } from './pruning.ts';
import type { RequestRetention } from './requests/requestRetention.ts';
import { registerRequestRoutes } from './requests/requestRoutes.ts';
import { documented } from './routeSchema.ts';
import type { MonitorStore } from './store/MonitorStore.ts';
import type { LogRetention } from './store/retention.ts';
import type { MonitorStatus, ProcessesResponse } from './types.ts';
import { registerUsageRoutes } from './usage/usageRoutes.ts';

const DEFAULT_PREFIX = '/v1/monitor';

/**
 * A hook run before each route, as a route's own `preHandler` is: with a
 * `done` callback, or async.
 */
export type MonitorPreHandler = (
  ...args: Parameters<preHandlerHookHandler>
) => void | Promise<unknown>;

/**
 * The store, or what opens it.
 */
export type StoreSource =
  | MonitorStore
  | Promise<MonitorStore>
  | (() => MonitorStore | Promise<MonitorStore>);

/**
 * Options for `serviceMonitorPlugin`: the store, the host's authentication,
 * what `GET /status` expects, and how long the lines are kept.
 */
export interface ServiceMonitorPluginOptions extends MonitorStatusOptions {
  /**
   * The store the routes read; a function is called at every request.
   */
  store: StoreSource;
  /**
   * Run before every route, to require the host's authentication: the lines
   * name paths, processes and errors nobody else needs to read.
   * @default undefined
   */
  preHandler?: MonitorPreHandler;
  /**
   * How often the lines past their retention are deleted while the server
   * runs, in milliseconds, the first time a minute after it is ready; 0 never
   * deletes them, for a service another process of which does.
   * @default 3600000
   */
  pruneIntervalMs?: number;
  /**
   * How long the lines are kept.
   * @default a week below `warn`, at most a million of them; ninety days for the others
   */
  retention?: LogRetention;
  /**
   * The route config of `POST /jobs/:id`, for a guard that reads it to ask
   * more of whoever starts a job than of whoever reads:
   * `{ accountRole: 'write' }` with service-accounts-backend.
   * @default undefined
   */
  jobRequestConfig?: Record<string, unknown>;
  /**
   * Who asks for a job, kept with its run: the account signed in.
   * @default undefined — nobody is named
   */
  jobRequester?: (request: FastifyRequest) => string | null;
  /**
   * How long the requests `recordRequests` keeps are kept, and their counts.
   * @default ninety days, at most ten million; the counts for good
   */
  requestRetention?: RequestRetention;
  /**
   * The route config of the routes that change the address rules, for a
   * guard that reads it: `{ accountRole: 'write' }` with
   * service-accounts-backend.
   * @default undefined
   */
  accessChangeConfig?: Record<string, unknown>;
  /**
   * Who changes the address rules, kept with each change: the account signed
   * in.
   * @default undefined — nobody is named
   */
  accessChanger?: (request: FastifyRequest) => string | null;
}

/**
 * A Fastify plugin answering what the monitor store holds, read-only:
 *
 * - `GET /logs` — a page of lines, by level, topic, role and text;
 * - `GET /logs/facets` — the topics and roles that have logged;
 * - `GET /processes` — what every running process last reported;
 * - `GET /host` — the machine's processor, memory and data volume;
 * - `GET /jobs` — every job the processes run, its last run and its next;
 * - `POST /jobs/:id` — ask the process running a job to run it;
 * - `GET /status` — the health checks, the machine, what the data directory
 *   holds, the processes and the jobs at once;
 * - `GET /requests`, `GET /requests/stats`, `GET /requests/addresses` and
 *   `GET /requests/refused` — the requests `recordRequests` keeps, their
 *   statistics, the busiest addresses and the refused ones;
 * - `GET /usage` and `GET /usage/:month` — what was answered each month, kept
 *   for good;
 * - `GET /access` and `GET /access/decision` — the access rules `guardAccess`
 *   applies, and what they say of an address;
 * - `POST /access/rules`, `PUT` and `DELETE /access/rules/:id` — the rules of
 *   everyone, of addresses and of tokens;
 * - `PUT /access/settings` — what a refused client is told.
 *
 * Mounted under `/v1/monitor`, or under the `prefix` it is registered with.
 * While the server runs it also deletes, once an hour, the lines and the
 * requests past their retention.
 * @param fastify - the instance
 * @param options - the store, and the host's authentication
 */
export const serviceMonitorPlugin: FastifyPluginAsync<
  ServiceMonitorPluginOptions
> = async (fastify, options) => {
  const register = (instance: FastifyInstance) => {
    registerRoutes(instance, options);
  };
  // Registered without a prefix, the plugin's own is the root: mount the
  // routes under the default instead.
  if (fastify.prefix === '/' || fastify.prefix === '') {
    await fastify.register(
      async (instance) => {
        register(instance);
      },
      { prefix: DEFAULT_PREFIX },
    );
  } else {
    register(fastify);
  }
};

/**
 * Register the routes, and the pruning.
 * @param fastify - the instance, under its prefix
 * @param options - the plugin's options
 */
function registerRoutes(
  fastify: FastifyInstance,
  options: ServiceMonitorPluginOptions,
): void {
  const {
    preHandler,
    dataDirectory,
    expectedRoles,
    mainRole,
    checks,
    pruneIntervalMs = 3_600_000,
    retention,
    jobRequestConfig,
    jobRequester,
    requestRetention,
    accessChangeConfig,
    accessChanger,
  } = options;
  const store = () =>
    Promise.resolve(
      typeof options.store === 'function' ? options.store() : options.store,
    );
  schedulePruning(fastify, store, pruneIntervalMs, retention, requestRetention);
  registerJobRoutes(fastify, {
    store,
    preHandler,
    requestConfig: jobRequestConfig,
    requester: jobRequester,
  });

  registerLogRoutes(fastify, { store, preHandler });
  registerRequestRoutes(fastify, { store, preHandler });
  registerUsageRoutes(fastify, { store, preHandler });
  registerAccessRoutes(fastify, {
    store,
    preHandler,
    changeConfig: accessChangeConfig,
    changer: accessChanger,
  });

  fastify.get(
    '/processes',
    {
      preHandler,
      schema: documented({
        summary: 'What every process of the service last reported',
      }),
    },
    async (): Promise<ProcessesResponse> => {
      const readAt = Date.now();
      const opened = await store();
      return { readAt, processes: opened.readProcesses(readAt) };
    },
  );

  fastify.get(
    '/host',
    {
      preHandler,
      schema: documented({
        summary: "The machine's processor, memory and data volume",
      }),
    },
    () => readHostMetrics(dataDirectory ?? process.cwd()),
  );

  fastify.get(
    '/status',
    {
      preHandler,
      schema: documented({
        summary:
          'The health checks, the machine and every process, read at one instant',
        description:
          'Everything a monitor page shows but the lines: whether the data volume and the memory hold, whether every process reports and every expected role runs, and the errors of the last hour, judged the worst first. The processor share is measured since the previous reading of `/status` or `/host`, so a page reads one of the two.',
      }),
    },
    async (): Promise<MonitorStatus> =>
      readMonitorStatus(await store(), {
        dataDirectory,
        expectedRoles,
        mainRole,
        checks,
      }),
  );
}
