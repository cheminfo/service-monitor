import type { FastifyInstance } from 'fastify';

import { documented } from '../routeSchema.ts';
import type {
  AccessRule,
  AccessRuleInput,
  AccessRuleStateInput,
  AccessToken,
  AccessTokenInput,
  CreatedAccessToken,
} from '../types.ts';

import { checkRule, checkToken } from './accessInput.ts';
import { badRequest, conflict, notFound } from './accessReplies.ts';
import type { AccessRouteOptions } from './accessRoutes.ts';
import {
  ID_PARAMS,
  RULE_BODY,
  STATE_BODY,
  TOKEN_BODY,
} from './accessSchemas.ts';
import { createToken } from './accessToken.ts';

/**
 * Register `POST /access/rules`, `POST /access/rules/:id/tokens`, whose answer
 * holds the token, `GET /access/rules/:id/token`, which answers it again, and
 * `PUT`, `PATCH` and `DELETE /access/rules/:id`.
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
        summary: 'Add a rule for addresses',
        body: RULE_BODY,
      }),
    },
    async (request, reply) => {
      const checked = checkRule(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      if (checked.kind === 'everyone') {
        return conflict(reply, 'Everyone already has a rule: change that one.');
      }
      const { access } = await store();
      const by = changer?.(request) ?? null;
      const added = access.rules.add(checked, by, Date.now());
      if (typeof added === 'string') return conflict(reply, added);
      await access.hosts.refresh();
      return reply.code(201).send(added);
    },
  );

  fastify.post<{ Params: { id: number }; Body: AccessTokenInput }>(
    '/access/rules/:id/tokens',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Create a token for a line of a rule',
        description:
          'The token opens a part of a route that needs one, from the addresses of the rule and within its limits. The answer holds the token itself.',
        params: ID_PARAMS,
        body: TOKEN_BODY,
      }),
    },
    async (request, reply) => {
      const checked = checkToken(request.body);
      if (typeof checked === 'string') return badRequest(reply, checked);
      const { access } = await store();
      const now = Date.now();
      const { id } = request.params;
      const rules = access.readAgain(now);
      const secret = await createToken();
      const added = access.rules.addToken(
        id,
        checked,
        (route, part) => rules.needsToken(route, part),
        { changedBy: changer?.(request) ?? null, now, secret },
      );
      if (added === undefined) {
        return notFound(
          reply,
          `No rule that can have a token has the id ${id}.`,
        );
      }
      if (typeof added === 'string') return conflict(reply, added);
      const created: CreatedAccessToken = { ...added, token: secret.token };
      return reply.code(201).header('cache-control', 'no-store').send(created);
    },
  );

  fastify.get<{ Params: { id: number } }>(
    '/access/rules/:id/token',
    {
      preHandler,
      // Who reads a token can use it, so it takes the right to create one.
      config: changeConfig,
      schema: documented({
        summary: 'Read a token again, to copy it',
        description:
          'The id is the one of the token. It is for whoever may change the rules.',
        params: ID_PARAMS,
      }),
    },
    async (request, reply): Promise<AccessToken> => {
      const { access } = await store();
      const { id } = request.params;
      const token = access.keptToken(id);
      if (token === undefined) {
        return notFound(reply, `No token has the id ${id}.`);
      }
      if (token === null) {
        return conflict(
          reply,
          'This token was created before tokens were kept: create another one.',
        );
      }
      reply.header('cache-control', 'no-store');
      return { token };
    },
  );

  fastify.put<{ Params: { id: number }; Body: AccessRuleInput }>(
    '/access/rules/:id',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Change a rule: it keeps its kind and its tokens',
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

  fastify.patch<{ Params: { id: number }; Body: AccessRuleStateInput }>(
    '/access/rules/:id',
    {
      preHandler,
      config: changeConfig,
      schema: documented({
        summary: 'Disable a rule or a token, or enable it again',
        description:
          'A disabled rule is skipped as if it were removed: its addresses follow the next rule naming them, and its tokens are refused. Everyone is never disabled.',
        params: ID_PARAMS,
        body: STATE_BODY,
      }),
    },
    async (request, reply): Promise<AccessRule> => {
      const { access } = await store();
      const { id } = request.params;
      const by = changer?.(request) ?? null;
      const { disabled } = request.body;
      const changed = access.rules.disable(id, disabled, by, Date.now());
      if (changed === undefined) {
        return notFound(
          reply,
          `No rule that can be disabled has the id ${id}.`,
        );
      }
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
          'Remove a rule and its tokens: its addresses follow the next one',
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
