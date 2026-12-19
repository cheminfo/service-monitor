import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { MonitorPreHandler } from '../plugin.ts';
import { statsPeriod } from '../requests/requestStatistics.ts';
import { documented } from '../routeSchema.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';
import type {
  AccessResponse,
  AccessSettings,
  AccessSettingsInput,
  AddressCheckResponse,
} from '../types.ts';

import { checkAddress, viewRules } from './accessCounts.ts';
import { checkRefusalMessage } from './accessInput.ts';
import { SETTINGS_BODY } from './accessSchemas.ts';
import { registerRuleRoutes } from './ruleRoutes.ts';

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

/**
 * Register the routes of the access rules: `GET /access`, every rule with its
 * requests; `GET /access/decision`, what the rules say of an address; `PUT
 * /access/settings`, what a refused client is told; and the routes that write
 * the rules.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, the host's authentication, and who changes
 */
export function registerAccessRoutes(
  fastify: FastifyInstance,
  options: AccessRouteOptions,
): void {
  const { store, preHandler, changeConfig, changer } = options;

  fastify.get<{ Querystring: { from?: number; to?: number } }>(
    '/access',
    {
      preHandler,
      schema: documented({
        summary: 'Every rule, its requests and what is used of its limits',
        description:
          'The requests of the period are counted, by the day, for the rule that decided on them.',
        querystring: {
          type: 'object',
          properties: { from: { type: 'integer' }, to: { type: 'integer' } },
        },
      }),
    },
    async (request): Promise<AccessResponse> => {
      const now = Date.now();
      const { from, to } = statsPeriod(
        { ...request.query, bucket: 'day' },
        now,
      );
      const opened = await store();
      const { access } = opened;
      return {
        from,
        to,
        settings: access.settings(),
        routes: access.routes(),
        rules: viewRules(opened, from, to, now),
        hosts: access.hosts.list(),
      };
    },
  );

  fastify.get<{ Querystring: { address: string } }>(
    '/access/decision',
    {
      preHandler,
      schema: documented({
        summary: 'What the rules say of an address, on each route',
        querystring: {
          type: 'object',
          required: ['address'],
          properties: { address: { type: 'string', maxLength: 100 } },
        },
      }),
    },
    async (request): Promise<AddressCheckResponse> =>
      checkAddress(await store(), request.query.address, Date.now()),
  );

  registerRuleRoutes(fastify, options);

  fastify.put<{ Body: AccessSettingsInput }>(
    '/access/settings',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Change what a refused client is told',
        body: SETTINGS_BODY,
      }),
    },
    async (request): Promise<AccessSettings> => {
      const { access } = await store();
      return access.writeSettings(
        checkRefusalMessage(request.body),
        changer?.(request) ?? null,
        Date.now(),
      );
    },
  );
}
