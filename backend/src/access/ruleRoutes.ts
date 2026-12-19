import type { FastifyInstance } from 'fastify';

import { documented } from '../routeSchema.ts';
import type { AccessRuleInput, CreatedAccessRule } from '../types.ts';

import { checkRule } from './accessInput.ts';
import { badRequest, conflict, notFound } from './accessReplies.ts';
import type { AccessRouteOptions } from './accessRoutes.ts';
import { ID_PARAMS, RULE_BODY } from './accessSchemas.ts';
import { createToken } from './accessToken.ts';

/**
 * Register `POST /access/rules`, whose answer holds the token of a rule of
 * the `token` kind, and `PUT` and `DELETE /access/rules/:id`.
 * @param fastify - the instance, under the plugin's prefix
 * @param options - the store, the host's authentication, and who changes
 */
export function registerRuleRoutes(
  fastify: FastifyInstance,
  options: AccessRouteOptions,
): void {
  const { store, preHandler, changeConfig, changer } = options;

  fastify.post<{ Body: AccessRuleInput }>(
    '/access/rules',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Add a rule, for addresses or for a token created with it',
        description:
          'The answer holds the token itself, this once: only its hash is kept.',
        body: RULE_BODY,
      }),
    },
    async (request, reply) => {
      const checked = checkRule(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      if (checked.kind === 'everyone') {
        return conflict(reply, 'Everyone already has a rule: change that one.');
      }
      const secret = checked.kind === 'token' ? await createToken() : null;
      const { access } = await store();
      const by = changer?.(request) ?? null;
      const added = access.rules.add(checked, by, Date.now(), secret);
      if (typeof added === 'string') return conflict(reply, added);
      await access.hosts.refresh();
      const created: CreatedAccessRule =
        secret === null ? added : { ...added, token: secret.token };
      return reply.code(201).header('cache-control', 'no-store').send(created);
    },
  );

  fastify.put<{ Params: { id: number }; Body: AccessRuleInput }>(
    '/access/rules/:id',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Change a rule: it keeps its kind, and its token',
        params: ID_PARAMS,
        body: RULE_BODY,
      }),
    },
    async (request, reply) => {
      const checked = checkRule(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      const { access } = await store();
      const { id } = request.params;
      const by = changer?.(request) ?? null;
      const changed = access.rules.change(id, checked, by, Date.now());
      if (typeof changed === 'string') return conflict(reply, changed);
      if (changed === undefined) {
        return notFound(
          reply,
          `No rule of the kind "${checked.kind}" has the id ${id}.`,
        );
      }
      await access.hosts.refresh();
      return changed;
    },
  );

  fastify.delete<{ Params: { id: number } }>(
    '/access/rules/:id',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary:
          'Remove a rule: its addresses follow the next one, and its token is refused',
        params: ID_PARAMS,
      }),
    },
    async (request, reply) => {
      const { access } = await store();
      const { id } = request.params;
      if (!access.rules.remove(id)) {
        return notFound(reply, `No rule that can be removed has the id ${id}.`);
      }
      return reply.code(204).send();
    },
  );
}
