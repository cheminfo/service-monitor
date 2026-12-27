import type { FastifyPluginAsync } from 'fastify';

import type { MonitorPreHandler, StoreSource } from '../plugin.ts';
import { documented } from '../routeSchema.ts';
import { storeOpener } from '../store/storeOpener.ts';
import type {
  StatisticsGroup,
  StatisticsMonthResponse,
  StatisticsPeriod,
  StatisticsResponse,
  UsageGroup,
  UsagePeriod,
} from '../types.ts';
import { MONTH_PARAMS, noRequestIn } from '../usage/usageRoutes.ts';

/**
 * Options for `serviceStatisticsPlugin`.
 */
export interface ServiceStatisticsPluginOptions {
  /**
   * The store `recordRequests` writes to; a function is called at every
   * request.
   */
  store: StoreSource;
  /**
   * Run before every route, to require the host's authentication.
   * @default undefined
   */
  preHandler?: MonitorPreHandler;
}

/**
 * A Fastify plugin answering how much a service is used, for the client of a
 * site, who must not read the monitor:
 *
 * - `GET /statistics` — the visits, visitors and requests of every month;
 * - `GET /statistics/:month` — one month by day, by hour and by route.
 *
 * No answer holds an address, a program, a refusal or an error. Register it in
 * a scope the client may read, and `serviceMonitorPlugin` in one they may not.
 * @param fastify - the instance, under the host's prefix
 * @param options - the store, and the host's authentication
 */
export const serviceStatisticsPlugin: FastifyPluginAsync<
  ServiceStatisticsPluginOptions
> = async (fastify, options) => {
  const { preHandler } = options;
  const store = storeOpener(options.store);

  fastify.get(
    '/statistics',
    {
      preHandler,
      schema: documented({
        summary: 'How much the service was used each month, the newest first',
        description: 'Months are in UTC. Refused requests are left out.',
      }),
    },
    async (): Promise<StatisticsResponse> => {
      const opened = await store();
      return { months: periodsOf(opened.requests.usage.months()) };
    },
  );

  fastify.get<{ Params: { month: string } }>(
    '/statistics/:month',
    {
      preHandler,
      schema: documented({
        summary: 'How much the service was used in a month',
        description:
          'By day, by hour and by route. Days and hours are in UTC. 404 when no request came in that month.',
        params: MONTH_PARAMS,
      }),
    },
    async (request, reply): Promise<StatisticsMonthResponse> => {
      const { month } = request.params;
      const opened = await store();
      const usage = opened.requests.usage.month(Date.parse(`${month}-01`));
      if (usage === null) return reply.code(404).send(noRequestIn(month));
      return {
        month: periodOf(usage.month),
        days: periodsOf(usage.days),
        hours: groupsOf(usage.hours),
        routes: groupsOf(usage.routes).toSorted(
          (a, b) => b.requests - a.requests,
        ),
      };
    },
  );
};

// Each field is named, so one added to the usage is never answered here.
function periodOf(period: UsagePeriod): StatisticsPeriod {
  const { start, visits, addresses, requests, refused } = period;
  return { start, visits, visitors: addresses, requests: requests - refused };
}

function periodsOf(periods: readonly UsagePeriod[]): StatisticsPeriod[] {
  const kept: StatisticsPeriod[] = [];
  for (const period of periods) kept.push(periodOf(period));
  return kept;
}

function groupsOf(groups: readonly UsageGroup[]): StatisticsGroup[] {
  const kept: StatisticsGroup[] = [];
  for (const { key, requests, refused } of groups) {
    if (requests > refused) kept.push({ key, requests: requests - refused });
  }
  return kept;
}
