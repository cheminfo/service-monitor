import type { FastifyInstance } from 'fastify';

import { parseAddress } from '../access/addressRange.ts';
import type { RefusalsResponse } from '../refusalTypes.ts';
import type {
  RequestAddress,
  RequestAddressesResponse,
  RequestBucket,
  RowsQuery,
} from '../requestTypes.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import type { RuleNames } from './addressColumns.ts';
import { busiestColumns } from './addressColumns.ts';
import { MAX_ROWS, pickRows } from './pickRows.ts';
import type { RequestRouteOptions } from './requestRoutes.ts';
import { statsPeriod } from './requestStatistics.ts';

/**
 * The bounds of a period, in a route's query.
 */
export const PERIOD = {
  from: { type: 'integer', description: 'The start, in unix milliseconds' },
  to: { type: 'integer', description: 'The end, in unix milliseconds' },
} as const;

const SEARCHED =
  '`q` searches them as smart-sqlite3-filter does: `47.82` for the addresses that start so, `served:>100`, `rule:~lab`.';

/**
 * Register `GET /requests/addresses`, the busiest addresses of a period, and
 * `GET /requests/refused`, the requests it refused.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, and the host's authentication
 */
export function registerAddressRoutes(
  fastify: FastifyInstance,
  options: RequestRouteOptions,
): void {
  const { store, preHandler } = options;

  fastify.get<{ Querystring: RowsQuery & { from?: number; to?: number } }>(
    '/requests/addresses',
    {
      preHandler,
      schema: documented({
        summary: 'The addresses that sent the most requests in a period',
        description: `The busiest first, unless \`sort\` says otherwise. ${SEARCHED}`,
        querystring: {
          type: 'object',
          properties: {
            ...PERIOD,
            ...rowsSchema([
              'address',
              'rule',
              'requests',
              'blocked',
              'limited',
              'serverErrors',
              'lastAt',
            ]),
          },
        },
      }),
    },
    async (request): Promise<RequestAddressesResponse> => {
      const {
        from: start,
        to: end,
        sort = 'requests',
        ...rest
      } = request.query;
      const now = Date.now();
      const { from, to } = statsPeriod(
        { from: start, to: end, bucket: 'day' },
        now,
      );
      const opened = await store();
      const ruleOf = opened.access.attribution(now);
      const totals = opened.requests.addressTotals(from, to);
      const addresses = new Array<RequestAddress>(totals.length);
      for (let index = 0; index < totals.length; index++) {
        const row = totals[index] as (typeof totals)[0];
        addresses[index] = { ...row, ruleId: ruleOf(row.address) };
      }
      const { rows, total, offset } = pickRows(
        addresses,
        { ...rest, sort },
        busiestColumns(ruleNames(opened)),
      );
      return { from, to, addresses: rows, total, offset };
    },
  );

  fastify.get<{
    Querystring: RowsQuery & {
      from?: number;
      to?: number;
      bucket?: RequestBucket;
      address?: string;
    };
  }>(
    '/requests/refused',
    {
      preHandler,
      schema: documented({
        summary: 'The requests refused in a period, by reason and by address',
        description: `Each address comes with its requests refused, its busiest hour, and the requests it was served in the days the period touches. The most refused come first, unless \`sort\` says otherwise. ${SEARCHED} The totals and the reasons are those of the whole period, whatever \`q\` says.`,
        querystring: {
          type: 'object',
          properties: {
            ...PERIOD,
            bucket: { enum: ['hour', 'day'] },
            address: { type: 'string', maxLength: 100 },
            ...rowsSchema([
              'address',
              'rule',
              'refused',
              'why',
              'busiestHour',
              'served',
              'firstAt',
              'lastAt',
            ]),
          },
        },
      }),
    },
    async (request): Promise<RefusalsResponse> => {
      const { address, from, to, bucket, ...rest } = request.query;
      const now = Date.now();
      const opened = await store();
      return opened.requests.refused.read(
        statsPeriod({ from, to, bucket }, now),
        opened.access.attribution(now),
        {
          ...rest,
          address: address === undefined ? undefined : canonical(address),
          ruleNames: ruleNames(opened),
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
export function canonical(address: string): string {
  return parseAddress(address)?.toString() ?? address;
}

function rowsSchema(columns: readonly string[]) {
  return {
    q: { type: 'string', maxLength: 200 },
    sort: { enum: columns },
    order: { enum: ['asc', 'desc'], default: 'desc' },
    offset: { type: 'integer', minimum: 0 },
    limit: { type: 'integer', minimum: 1, maximum: MAX_ROWS },
  };
}

function ruleNames(store: MonitorStore): RuleNames {
  const names = new Map<number, string>();
  for (const { id, label } of store.access.rules.list()) names.set(id, label);
  return names;
}
