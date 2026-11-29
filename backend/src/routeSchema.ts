import type { FastifySchema } from 'fastify';

/**
 * A route's schema, with what the API documentation says of it. The keys are
 * \@fastify/swagger's, which Fastify keeps and ignores when it is absent.
 * @param schema - the summary, the description and the validation
 * @param schema.summary - one line
 * @param schema.description - more, when the summary is not enough
 * @returns the schema
 */
export function documented(
  schema: { summary: string; description?: string } & FastifySchema,
): FastifySchema {
  return { tags: ['monitor'], ...schema } as FastifySchema;
}
