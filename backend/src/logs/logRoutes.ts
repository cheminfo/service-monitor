import type { FastifyInstance } from 'fastify';

import { LEVELS } from '../levels.ts';
import type { MonitorPreHandler } from '../plugin.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import { MAX_LIMIT } from '../store/logQuery.ts';
import type { LogFacetsResponse, LogLevel, LogsResponse } from '../types.ts';

interface LogsQuerystring {
  minLevel?: LogLevel;
  topic?: string[];
  role?: string[];
  q?: string;
  before?: number;
  after?: number;
  limit?: number;
}

/**
 * Register `GET /logs`, a page of lines by level, topic, role and text, and
 * `GET /logs/facets`, the topics and roles that have logged.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, and the host's authentication
 * @param options.store - opens the store
 * @param options.preHandler - the host's authentication
 */
export function registerLogRoutes(
  fastify: FastifyInstance,
  options: {
    store: () => Promise<MonitorStore>;
    preHandler?: MonitorPreHandler;
  },
): void {
  const { store, preHandler } = options;

  fastify.get<{ Querystring: LogsQuerystring }>(
    '/logs',
    {
      preHandler,
      schema: documented({
        summary: 'A page of what every process logged, the newest first',
        description:
          'Filtered by the least severe level, by topic and by role, any of which may repeat, and by text the message holds. `before` reads the next older page; `after` the lines written since, the oldest first. A text search reads the most recent lines only, and says so with `truncated`.',
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            minLevel: { type: 'string', enum: [...LEVELS] },
            topic: { type: 'array', items: { type: 'string' }, maxItems: 50 },
            role: { type: 'array', items: { type: 'string' }, maxItems: 50 },
            q: { type: 'string', maxLength: 200 },
            before: { type: 'integer', minimum: 1 },
            after: { type: 'integer', minimum: 0 },
            limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT },
          },
        },
      }),
    },
    async (request): Promise<LogsResponse> => {
      const { minLevel, topic, role, q, before, after, limit } = request.query;
      const opened = await store();
      return opened.queryLogs({
        minLevel,
        topics: topic,
        roles: role,
        text: q?.trim(),
        before,
        after,
        limit,
      });
    },
  );

  fastify.get(
    '/logs/facets',
    {
      preHandler,
      schema: documented({ summary: 'The topics and roles that have logged' }),
    },
    async (): Promise<LogFacetsResponse> => {
      const opened = await store();
      return opened.logFacets();
    },
  );
}
