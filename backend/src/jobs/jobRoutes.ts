import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { JobRequestResponse, JobsResponse } from '../jobTypes.ts';
import type { MonitorPreHandler } from '../plugin.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

/**
 * How the job routes reach the store and the host's authentication.
 */
export interface JobRouteOptions {
  /**
   * Opens the store.
   */
  store: () => Promise<MonitorStore>;
  /**
   * The host's authentication, run before both routes.
   */
  preHandler?: MonitorPreHandler;
  /**
   * The route config of `POST /jobs/:id`, for a host whose guard reads it.
   */
  requestConfig?: Record<string, unknown>;
  /**
   * Who asks for a job.
   */
  requester?: (request: FastifyRequest) => string | null;
}

/**
 * Register `GET /jobs`, every job with its last run and its next, and
 * `POST /jobs/:id`, which asks the process running a job to run it.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, and the host's authentication
 */
export function registerJobRoutes(
  fastify: FastifyInstance,
  options: JobRouteOptions,
): void {
  const { store, preHandler, requestConfig, requester } = options;

  fastify.get(
    '/jobs',
    {
      preHandler,
      schema: documented({
        summary: 'Every job the processes run, its last run and its next',
      }),
    },
    async (): Promise<JobsResponse> => {
      const readAt = Date.now();
      const opened = await store();
      return { readAt, jobs: opened.jobs.read() };
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/jobs/:id',
    {
      preHandler,
      config: requestConfig,
      schema: documented({
        summary: 'Ask the process running a job to run it',
        description:
          'The process takes the request within seconds once it is free: a job already running is run again after it ends. Asked for again before its process took it, the job keeps the first asking. 404 for a job no process declares, 409 for one that only runs by itself.',
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', minLength: 1, maxLength: 100 } },
        },
      }),
    },
    async (request, reply) => {
      const { id } = request.params;
      const opened = await store();
      const outcome = opened.jobs.request(
        id,
        requester?.(request) ?? null,
        Date.now(),
      );
      if (outcome.kind === 'unknown') {
        return reply
          .code(404)
          .send({ error: 'Not Found', message: `No job is named "${id}".` });
      }
      if (outcome.kind === 'not-startable') {
        return reply.code(409).send({
          error: 'Conflict',
          message: `"${id}" runs only by itself, and cannot be asked for.`,
        });
      }
      const answer: JobRequestResponse = { requestedAt: outcome.requestedAt };
      return reply.code(202).send(answer);
    },
  );
}
