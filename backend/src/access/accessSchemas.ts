import { MAX_WINDOW_MS } from './accessInput.ts';

const LIMITS = {
  type: 'array',
  maxItems: 10,
  items: {
    type: 'object',
    required: ['requests', 'windowMs'],
    properties: {
      requests: { type: 'integer', minimum: 1 },
      windowMs: { type: 'integer', minimum: 1000, maximum: MAX_WINDOW_MS },
    },
  },
} as const;

export const ID_PARAMS = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'integer' } },
} as const;

export const RULE_BODY = {
  type: 'object',
  required: ['kind', 'routes'],
  properties: {
    kind: { enum: ['everyone', 'addresses', 'token'] },
    label: { type: 'string', maxLength: 200 },
    addresses: {
      type: 'array',
      maxItems: 200,
      items: { type: 'string', maxLength: 253 },
    },
    routes: {
      type: 'array',
      maxItems: 200,
      items: {
        type: 'object',
        required: ['route', 'policy'],
        properties: {
          route: { type: ['string', 'null'], maxLength: 300 },
          part: { type: ['string', 'null'], maxLength: 100 },
          policy: { enum: ['allow', 'limit', 'block'] },
          limits: LIMITS,
        },
      },
    },
    limitScope: { enum: ['address', 'rule'] },
    note: { type: 'string', maxLength: 2000 },
    expiresAt: { type: ['integer', 'null'] },
  },
} as const;

export const SETTINGS_BODY = {
  type: 'object',
  required: ['refusalMessage'],
  properties: {
    refusalMessage: { type: ['string', 'null'], maxLength: 1000 },
  },
} as const;
