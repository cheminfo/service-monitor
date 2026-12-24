import type { FastifyInstance, HTTPMethods } from 'fastify';
import type { HTTPMethod } from 'find-my-way';
import createRouter from 'find-my-way';

import type { RequestRow } from '../requests/requestStatements.ts';

import { hostOf } from './hostOf.ts';
import type { AccessLine } from './parseAccessLine.ts';

/**
 * The route of an address, or null for one that is not recorded.
 */
export type RouteOf = (method: string, url: string) => string | null;

/**
 * The request a line tells.
 * @param line - what the line says
 * @param route - the route that answered
 * @returns it, its duration, its source and its detail unknown
 */
export function rowOf(line: AccessLine, route: string): RequestRow {
  const { at, address, method, url, status, bytes, referer, userAgent } = line;
  const isLimited = status === 429;
  const isBlocked = status === 401 || status === 403;
  const refusal = isLimited ? 'limit' : status === 403 ? 'blocked' : null;
  return {
    at,
    durationMs: 0,
    method,
    route,
    part: '',
    path: (url.split('?', 1)[0] ?? '').slice(0, 300),
    status,
    address,
    ruleId: null,
    access: isLimited ? 'limited' : isBlocked ? 'blocked' : 'allowed',
    refusal,
    source: '',
    detail: null,
    userAgent: userAgent?.slice(0, 200) ?? null,
    bytes,
    referrer: hostOf(referer),
  };
}

/**
 * Follow the routes a scope registers.
 * @param fastify - the scope, before its routes are registered
 * @returns what finds the route of an address, as Fastify does
 */
export function collectRoutes(fastify: FastifyInstance): RouteOf {
  const router = createRouter();
  fastify.addHook('onRoute', ({ method, url }) => {
    const methods: HTTPMethods[] = Array.isArray(method) ? method : [method];
    for (const one of methods) {
      const name = one as HTTPMethod;
      if (!router.hasRoute(name, url)) router.on(name, url, noHandler, { url });
    }
  });
  return (method, url) => {
    try {
      const found = router.find(method as HTTPMethod, url);
      return (found?.store as { url: string } | undefined)?.url ?? null;
    } catch {
      return null;
    }
  };
}

function noHandler(): void {
  // The router only finds the route.
}
