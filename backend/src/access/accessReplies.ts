import type { FastifyReply } from 'fastify';

/**
 * Answer 400: what the operator wrote is wrong.
 * @param reply - the reply
 * @param message - what is wrong with it
 * @returns the reply, sent
 */
export function badRequest(reply: FastifyReply, message: string) {
  return reply.code(400).send({ error: 'Bad Request', message });
}

/**
 * Answer 409: another rule stands in the way.
 * @param reply - the reply
 * @param message - which one
 * @returns the reply, sent
 */
export function conflict(reply: FastifyReply, message: string) {
  return reply.code(409).send({ error: 'Conflict', message });
}

/**
 * Answer 404: there is nothing to change.
 * @param reply - the reply
 * @param message - what was not found
 * @returns the reply, sent
 */
export function notFound(reply: FastifyReply, message: string) {
  return reply.code(404).send({ error: 'Not Found', message });
}
