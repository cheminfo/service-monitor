import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { parseAddress } from '../access/addressRange.ts';
import type { StoreSource } from '../plugin.ts';
import { hostOf } from '../restore/hostOf.ts';
import { restoreOnReady } from '../restore/restoreRequests.ts';
import { deferredWrite } from '../store/deferredWrite.ts';
import { storeOpener } from '../store/storeOpener.ts';

import type { RequestRetention } from './requestRetention.ts';
import { requestState } from './requestState.ts';
import type { RequestRow } from './requestStatements.ts';

/**
 * How `recordRequests` keeps the requests of a scope.
 */
export interface RequestRecordingOptions {
  /**
   * The store the requests are written to.
   */
  store: StoreSource;
  /**
   * Whether a request is kept.
   * @default every request of the scope
   */
  match?: (request: FastifyRequest) => boolean;
  /**
   * How long the requests wait to be written together, in milliseconds.
   * @default 1000
   */
  flushMs?: number;
  /**
   * The folder of the logs given to `apacheLogs` of fastify-apache-logs,
   * usually `data/logs`. A new store is filled from its `http/access_log`
   * files while the server answers. `match` is not asked about their lines.
   * @default undefined — a new store starts empty
   */
  logsDirectory?: string;
  /**
   * How long the plugin keeps the requests: older ones are only counted when
   * they are read from the access log.
   * @default ninety days; the counts for good
   */
  retention?: RequestRetention;
}

/**
 * The most requests waiting to be written: past it, a store that cannot be
 * written loses the oldest rather than filling the memory.
 */
const MAX_PENDING = 10_000;

/**
 * Keep every request of a scope in the monitor store once it is answered:
 * when it arrived, how long it took, its route, its status, its client, what
 * the access rules made of it, and what the service said with
 * `annotateRequest`. The requests are written together, once a second, and
 * those waiting when the server closes are written then.
 *
 * Call it in the scope of the routes it keeps, before they are registered.
 * @param fastify - the scope
 * @param options - the store, and the requests kept
 */
export function recordRequests(
  fastify: FastifyInstance,
  options: RequestRecordingOptions,
): void {
  const { match, flushMs = 1000, logsDirectory, retention } = options;
  const store = storeOpener(options.store);
  if (logsDirectory !== undefined) {
    restoreOnReady(fastify, { store, logsDirectory, retention });
  }
  let pending: RequestRow[] = [];

  const flush = async () => {
    const rows = pending;
    pending = [];
    try {
      const opened = await store();
      opened.requests.insert(rows);
    } catch (error: unknown) {
      fastify.log.warn(
        { err: error },
        `${rows.length} requests could not be recorded`,
      );
    }
  };

  const scheduleFlush = deferredWrite(fastify, flush, flushMs);

  fastify.addHook('onRequest', async (request: FastifyRequest) => {
    if (match === undefined || match(request)) requestState(request);
  });

  fastify.addHook(
    'onResponse',
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (match !== undefined && !match(request)) return;
      pending.push(rowOf(request, reply));
      if (pending.length > MAX_PENDING) pending.shift();
      scheduleFlush();
    },
  );
}

/**
 * A request as it is kept.
 * @param request - the request
 * @param reply - its answer, sent
 * @returns the row
 */
function rowOf(request: FastifyRequest, reply: FastifyReply): RequestRow {
  const state = requestState(request);
  const query = request.url.indexOf('?');
  const path = query === -1 ? request.url : request.url.slice(0, query);
  const userAgent = request.headers['user-agent'];
  return {
    at: state.at,
    durationMs: Math.round(reply.elapsedTime * 100) / 100,
    method: request.method,
    route: request.routeOptions.url ?? path,
    part: state.part ?? '',
    path: path.slice(0, 300),
    status: reply.statusCode,
    address: parseAddress(request.ip)?.toString() ?? request.ip,
    ruleId: state.ruleId,
    access: state.access,
    refusal: state.refusal,
    source: state.source ?? '',
    detail: state.detail === null ? null : JSON.stringify(state.detail),
    userAgent: userAgent === undefined ? null : userAgent.slice(0, 200),
    bytes: Number(reply.getHeader('content-length')) || 0,
    referrer: referrerOf(request),
  };
}

/**
 * The host of the page that sent a request. A page of another site often
 * names only its origin.
 * @param request - the request
 * @returns it, or `''` when there is none
 */
function referrerOf(request: FastifyRequest): string {
  const { referer, origin } = request.headers;
  return hostOf(referer ?? origin ?? '');
}
