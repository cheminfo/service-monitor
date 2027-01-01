import { NOW } from '../../__tests__/fixtures.ts';
import type { RefusalsResponse } from '../../types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Two addresses refused, one of them for two reasons.
 */
export const REFUSALS: RefusalsResponse = {
  from: NOW - 2 * HOUR,
  to: NOW,
  bucket: 'hour',
  slots: [NOW - 2 * HOUR, NOW - HOUR],
  totals: { requests: 1250, addresses: 2 },
  byRefusal: [
    { key: 'limit', counts: [200, 1000], requests: 1200 },
    { key: 'blocked', counts: [50, 0], requests: 50 },
  ],
  addresses: [
    {
      address: '198.51.100.7',
      ruleId: null,
      refused: 1200,
      byRefusal: { limit: 1200 },
      served: 120,
      busiestHour: 1000,
      firstAt: NOW - 2 * HOUR,
      lastAt: NOW - MINUTE,
    },
    {
      address: '192.0.2.8',
      ruleId: 3,
      refused: 50,
      byRefusal: { limit: 10, blocked: 40 },
      served: 0,
      busiestHour: 50,
      firstAt: NOW - 2 * HOUR,
      lastAt: NOW - 2 * HOUR,
    },
  ],
  total: 2,
  offset: 0,
};
