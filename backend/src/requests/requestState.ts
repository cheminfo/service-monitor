import type { FastifyRequest } from 'fastify';

import type { RefusalReason, RequestAccess } from '../requestTypes.ts';

/**
 * What the service says about a request it answered.
 */
export interface RequestAnnotation {
  /**
   * Where the answer came from: `cache`, `computed`, the remote service it
   * asked.
   * @default undefined — the service does not say
   */
  source?: string;
  /**
   * What is worth keeping about it: its options, its timings. Merged with
   * what an earlier call kept.
   * @default undefined
   */
  detail?: Record<string, unknown>;
}

/**
 * What the recorder and the guard know of a request while it is answered.
 */
export interface RequestState {
  /**
   * When it arrived, in unix milliseconds.
   */
  at: number;
  /**
   * The part of its route it asks for; null for none, and before it is judged.
   */
  part: string | null;
  access: RequestAccess;
  ruleId: number | null;
  refusal: RefusalReason | null;
  source: string | null;
  detail: Record<string, unknown> | null;
}

const states = new WeakMap<FastifyRequest, RequestState>();

/**
 * The state of a request, created when it is first asked for.
 * @param request - the request
 * @returns its state
 */
export function requestState(request: FastifyRequest): RequestState {
  let state = states.get(request);
  if (state === undefined) {
    state = {
      at: Date.now(),
      part: null,
      access: 'allowed',
      ruleId: null,
      refusal: null,
      source: null,
      detail: null,
    };
    states.set(request, state);
  }
  return state;
}

/**
 * Say where the answer to a request came from, and what is worth keeping
 * about it, for the requests `recordRequests` keeps.
 *
 * - A later `source` replaces an earlier one.
 * - A later `detail` is merged into the earlier one.
 * - A request no recorder keeps is annotated for nothing.
 * @param request - the request being answered
 * @param annotation - its source and its detail
 */
export function annotateRequest(
  request: FastifyRequest,
  annotation: RequestAnnotation,
): void {
  const state = requestState(request);
  if (annotation.source !== undefined) state.source = annotation.source;
  if (annotation.detail !== undefined) {
    state.detail = { ...state.detail, ...annotation.detail };
  }
}
