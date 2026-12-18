import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { MonitorPreHandler } from '../plugin.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type {
  AccessDecision,
  AccessMode,
  AccessRangeInput,
  AccessRangesResponse,
  AccessSettings,
  RateLimit,
} from '../types.ts';

import { checkRange, checkSettings } from './accessInput.ts';
import { countsByRange } from './rangeCounts.ts';

/**
 * How the access routes reach the store, the host's authentication, and who
 * changes the rules.
 */
export interface AccessRouteOptions {
  /**
   * Opens the store.
   */
  store: () => Promise<MonitorStore>;
  /**
   * The host's authentication, run before every route.
   */
  preHandler?: MonitorPreHandler;
  /**
   * The route config of the routes that change the rules, for a guard that
   * asks more of whoever changes them than of whoever reads them.
   */
  changeConfig?: Record<string, unknown>;
  /**
   * Who changes them, kept with each change.
   */
  changer?: (request: FastifyRequest) => string | null;
}

const LIMIT_SCHEMA = {
  type: ['object', 'null'],
  required: ['requests', 'windowMs', 'scope'],
  properties: {
    requests: { type: 'integer', minimum: 1 },
    windowMs: { type: 'integer', minimum: 1000, maximum: 86_400_000 },
    scope: { enum: ['address', 'range'] },
  },
} as const;

const RANGE_BODY = {
  type: 'object',
  required: ['cidr', 'label', 'policy'],
  properties: {
    cidr: { type: 'string', maxLength: 100 },
    label: { type: 'string', maxLength: 200 },
    policy: { enum: ['allow', 'limit', 'block'] },
    limit: LIMIT_SCHEMA,
    note: { type: 'string', maxLength: 2000 },
    expiresAt: { type: ['integer', 'null'] },
  },
} as const;

const ID_PARAMS = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'integer' } },
} as const;

/**
 * Register the routes of the address rules: `GET /access`, every range with
 * its requests and the settings; `GET /access/decision`, what the rules say
 * of an address; `POST /access/ranges`, `PUT` and `DELETE
 * /access/ranges/:id`; and `PUT /access/settings`.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, the host's authentication, and who changes
 */
export function registerAccessRoutes(
  fastify: FastifyInstance,
  options: AccessRouteOptions,
): void {
  const { store, preHandler, changeConfig, changer } = options;
  const changedBy = (request: FastifyRequest) => changer?.(request) ?? null;

  fastify.get<{ Querystring: { from?: number; to?: number } }>(
    '/access',
    {
      preHandler,
      schema: documented({
        summary: 'Every range of addresses, its rule and its requests',
        description:
          'The requests of the period are counted, by the day, for the range each address falls in most specifically, an expired range included.',
        querystring: {
          type: 'object',
          properties: { from: { type: 'integer' }, to: { type: 'integer' } },
        },
      }),
    },
    async (request): Promise<AccessRangesResponse> => {
      const now = Date.now();
      const { from, to } = statsPeriod(
        { ...request.query, bucket: 'day' },
        now,
      );
      const opened = await store();
      return {
        from,
        to,
        settings: opened.access.settings(),
        ranges: countsByRange(opened, from, to, now),
      };
    },
  );

  fastify.get<{ Querystring: { address: string } }>(
    '/access/decision',
    {
      preHandler,
      schema: documented({
        summary: 'What the rules say of an address',
        querystring: {
          type: 'object',
          required: ['address'],
          properties: { address: { type: 'string', maxLength: 100 } },
        },
      }),
    },
    async (request): Promise<AccessDecision> => {
      const opened = await store();
      return opened.access.decide(request.query.address, Date.now());
    },
  );

  fastify.post<{ Body: AccessRangeInput }>(
    '/access/ranges',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Add a range of addresses and its rule',
        body: RANGE_BODY,
      }),
    },
    async (request, reply) => {
      const checked = checkRange(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      const opened = await store();
      const written = opened.access.write(
        checked,
        changedBy(request),
        Date.now(),
      );
      if (typeof written === 'string') return conflict(reply, written);
      return reply.code(201).send(written);
    },
  );

  fastify.put<{ Params: { id: number }; Body: AccessRangeInput }>(
    '/access/ranges/:id',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Change a range of addresses or its rule',
        params: ID_PARAMS,
        body: RANGE_BODY,
      }),
    },
    async (request, reply) => {
      const checked = checkRange(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      const opened = await store();
      const { id } = request.params;
      const written = opened.access.write(
        checked,
        changedBy(request),
        Date.now(),
        id,
      );
      if (typeof written === 'string') return conflict(reply, written);
      if (written === undefined) return notFound(reply, id);
      return written;
    },
  );

  fastify.delete<{ Params: { id: number } }>(
    '/access/ranges/:id',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Remove a range: its addresses then follow the settings',
        params: ID_PARAMS,
      }),
    },
    async (request, reply) => {
      const opened = await store();
      const { id } = request.params;
      if (!opened.access.remove(id)) return notFound(reply, id);
      return reply.code(204).send();
    },
  );

  fastify.put<{ Body: { mode: AccessMode; defaultLimit?: RateLimit | null } }>(
    '/access/settings',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Change the rule for the addresses no range names',
        body: {
          type: 'object',
          required: ['mode'],
          properties: {
            mode: { enum: ['open', 'listed'] },
            defaultLimit: LIMIT_SCHEMA,
          },
        },
      }),
    },
    async (request, reply): Promise<AccessSettings> => {
      const checked = checkSettings(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      const opened = await store();
      return opened.access.writeSettings(
        checked,
        changedBy(request),
        Date.now(),
      );
    },
  );
}

function badRequest(reply: FastifyReply, message: string) {
  return reply.code(400).send({ error: 'Bad Request', message });
}

function conflict(reply: FastifyReply, message: string) {
  return reply.code(409).send({ error: 'Conflict', message });
}

function notFound(reply: FastifyReply, id: number) {
  return reply
    .code(404)
    .send({ error: 'Not Found', message: `No range has the id ${id}.` });
}
