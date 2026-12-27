import type { FastifyInstance } from 'fastify';

import type { RequestRouteOptions } from '../requests/requestRoutes.ts';
import { documented } from '../routeSchema.ts';
import type { UsageMonthResponse, UsageResponse } from '../usageTypes.ts';

/**
 * Register `GET /usage`, the totals of every month, and `GET /usage/:month`,
 * one month in detail.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, and the host's authentication
 */
export function registerUsageRoutes(
  fastify: FastifyInstance,
  options: RequestRouteOptions,
): void {
  const { store, preHandler } = options;

  fastify.get(
    '/usage',
    {
      preHandler,
      schema: documented({
        summary: 'What the service answered each month, the newest first',
        description: 'Kept for good, unlike the requests. Months are in UTC.',
      }),
    },
    async (): Promise<UsageResponse> => {
      const opened = await store();
      return { months: opened.requests.usage.months() };
    },
  );

  fastify.get<{ Params: { month: string } }>(
    '/usage/:month',
    {
      preHandler,
      schema: documented({
        summary: 'What the service answered in a month',
        description:
          'By day, by hour, and by route, status, source, address, program and referring host: the hundred busiest of each. Days and hours are in UTC. 404 when no request came in that month.',
        params: MONTH_PARAMS,
      }),
    },
    async (request, reply): Promise<UsageMonthResponse> => {
      const { month } = request.params;
      const opened = await store();
      const usage = opened.requests.usage.month(Date.parse(`${month}-01`));
      if (usage !== null) return usage;
      return reply.code(404).send(noRequestIn(month));
    },
  );
}

/**
 * The parameters of a route that answers one month.
 */
export const MONTH_PARAMS = {
  type: 'object',
  properties: {
    month: {
      type: 'string',
      pattern: String.raw`^\d{4}-(0[1-9]|1[0-2])$`,
      description: 'The month, such as `2026-12`',
    },
  },
};

/**
 * What a month without a request is answered with.
 * @param month - the month, such as `2026-12`
 * @returns the body of the 404
 */
export function noRequestIn(month: string) {
  return {
    statusCode: 404,
    error: 'Not Found',
    message: `No request came in ${month}.`,
  };
}
