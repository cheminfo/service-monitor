import type { FastifyInstance } from 'fastify';

import { parseAddress } from '../access/addressRange.ts';
import type { MonitorPreHandler } from '../plugin.ts';
import type { RefusalsResponse } from '../refusalTypes.ts';
import type {
  RequestAccess,
  RequestAddress,
  RequestAddressesResponse,
  RequestBucket,
  RequestRule,
  RequestStatsResponse,
  RequestsResponse,
} from '../requestTypes.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { statsPeriod } from './requestStatistics.ts';

/**
 * How the request routes reach the store and the host's authentication.
 */
export interface RequestRouteOptions {
  /**
   * Opens the store.
   */
  store: () => Promise<MonitorStore>;
  /**
   * The host's authentication, run before every route.
   */
  preHandler?: MonitorPreHandler;
}

const PERIOD = {
  from: { type: 'integer', description: 'The start, in unix milliseconds' },
  to: { type: 'integer', description: 'The end, in unix milliseconds' },
} as const;

/**
 * Register `GET /requests`, a page of requests, `GET /requests/stats`, their
 * statistics over a period, `GET /requests/addresses`, the busiest addresses
 * of a period, and `GET /requests/refused`, the requests it refused.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, and the host's authentication
 */
export function registerRequestRoutes(
  fastify: FastifyInstance,
  options: RequestRouteOptions,
): void {
  const { store, preHandler } = options;

  fastify.get<{
    Querystring: {
      before?: number;
      limit?: number;
      address?: string;
      ruleId?: number;
      route?: string;
      part?: string;
      source?: string;
      access?: RequestAccess;
      failed?: 'client' | 'server';
    };
  }>(
    '/requests',
    {
      preHandler,
      schema: documented({
        summary: 'A page of the requests answered, the newest first',
        querystring: {
          type: 'object',
          properties: {
            before: { type: 'integer' },
            limit: { type: 'integer', minimum: 1, maximum: 500 },
            address: { type: 'string', maxLength: 100 },
            ruleId: { type: 'integer' },
            route: { type: 'string', maxLength: 300 },
            part: { type: 'string', maxLength: 100 },
            source: { type: 'string', maxLength: 100 },
            access: { enum: ['allowed', 'blocked', 'limited'] },
            failed: { enum: ['client', 'server'] },
          },
        },
      }),
    },
    async (request): Promise<RequestsResponse> => {
      const { address, ...query } = request.query;
      const opened = await store();
      const page = opened.requests.page({
        ...query,
        address: address === undefined ? undefined : canonical(address),
      });
      const rules = new Map<number, RequestRule>();
      for (const { id, label, kind } of opened.access.rules.list()) {
        rules.set(id, { label, isToken: kind === 'token' });
      }
      for (const entry of page.requests) {
        if (entry.ruleId !== null) entry.rule = rules.get(entry.ruleId) ?? null;
      }
      return page;
    },
  );

  fastify.get<{
    Querystring: {
      from?: number;
      to?: number;
      bucket?: RequestBucket;
      route?: string;
      part?: string;
      ruleId?: number;
      address?: string;
    };
  }>(
    '/requests/stats',
    {
      preHandler,
      schema: documented({
        summary: 'The requests of a period, by source, by access and by route',
        description:
          'Cut by the hour up to a week and by the day past it, in UTC. With `ruleId` or `address`, the requests that access rule decided on, or those of that address alone, by the day and without routes.',
        querystring: {
          type: 'object',
          properties: {
            ...PERIOD,
            bucket: { enum: ['hour', 'day'] },
            route: { type: 'string', maxLength: 300 },
            part: { type: 'string', maxLength: 100 },
            ruleId: { type: 'integer' },
            address: { type: 'string', maxLength: 100 },
          },
        },
      }),
    },
    async (request): Promise<RequestStatsResponse> => {
      const { ruleId, address, route, part, ...period } = request.query;
      const now = Date.now();
      const opened = await store();
      const byDay = statsPeriod({ ...period, bucket: 'day' }, now);
      if (ruleId !== undefined) {
        return opened.requests.ruleStats(byDay, ruleId);
      }
      if (address !== undefined) {
        const wanted = canonical(address);
        return opened.requests.addressStats(byDay, (one) => one === wanted);
      }
      return opened.requests.stats(statsPeriod(period, now), route, part);
    },
  );

  fastify.get<{ Querystring: { from?: number; to?: number; limit?: number } }>(
    '/requests/addresses',
    {
      preHandler,
      schema: documented({
        summary: 'The addresses that sent the most requests in a period',
        querystring: {
          type: 'object',
          properties: {
            ...PERIOD,
            limit: { type: 'integer', minimum: 1, maximum: 500 },
          },
        },
      }),
    },
    async (request): Promise<RequestAddressesResponse> => {
      const now = Date.now();
      const { from, to } = statsPeriod(
        { ...request.query, bucket: 'day' },
        now,
      );
      const opened = await store();
      const ruleOf = opened.access.attribution(now);
      const rows = opened.requests.addressTotals(
        from,
        to,
        request.query.limit ?? 50,
      );
      const addresses = new Array<RequestAddress>(rows.length);
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index] as (typeof rows)[0];
        addresses[index] = { ...row, ruleId: ruleOf(row.address) };
      }
      return { from, to, addresses };
    },
  );

  fastify.get<{
    Querystring: {
      from?: number;
      to?: number;
      bucket?: RequestBucket;
      address?: string;
      limit?: number;
    };
  }>(
    '/requests/refused',
    {
      preHandler,
      schema: documented({
        summary: 'The requests refused in a period, by reason and by address',
        description:
          'Each address comes with its requests refused, its busiest hour, and the requests it was served in the days the period touches.',
        querystring: {
          type: 'object',
          properties: {
            ...PERIOD,
            bucket: { enum: ['hour', 'day'] },
            address: { type: 'string', maxLength: 100 },
            limit: { type: 'integer', minimum: 1, maximum: 500 },
          },
        },
      }),
    },
    async (request): Promise<RefusalsResponse> => {
      const { address, limit, ...period } = request.query;
      const now = Date.now();
      const opened = await store();
      return opened.requests.refused.read(
        statsPeriod(period, now),
        opened.access.attribution(now),
        {
          address: address === undefined ? undefined : canonical(address),
          limit,
        },
      );
    },
  );
}

/**
 * An address as the requests keep it.
 * @param address - the address, as the reader wrote it
 * @returns it
 */
function canonical(address: string): string {
  return parseAddress(address)?.toString() ?? address;
}
