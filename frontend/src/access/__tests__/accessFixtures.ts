import { NOW } from '../../__tests__/fixtures.ts';
import type {
  AccessCounts,
  AccessResponse,
  AccessRuleView,
  RefusalsResponse,
} from '../../types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The routes the rules guard.
 */
export const CARBON = '/v1/predict/carbon';
export const PROTON = '/v1/predict/proton';

const NONE: AccessCounts = {
  requests: 0,
  clientErrors: 0,
  serverErrors: 0,
  durationMs: 0,
  blocked: 0,
  limited: 0,
  addresses: 0,
  lastAt: null,
};

const WRITTEN = {
  note: '',
  expiresAt: null,
  createdAt: NOW - DAY,
  updatedAt: null,
  changedBy: null,
};

/**
 * Everyone, held to two limits on every route.
 */
export const EVERYONE: AccessRuleView = {
  ...WRITTEN,
  id: 1,
  kind: 'everyone',
  label: 'Everyone',
  addresses: [],
  hint: null,
  routes: [
    {
      route: null,
      part: null,
      policy: 'limit',
      limits: [
        { requests: 5, windowMs: 5 * MINUTE },
        { requests: 20, windowMs: DAY },
      ],
    },
  ],
  limitScope: 'address',
  counts: { ...NONE, requests: 1300, limited: 1200, addresses: 41 },
  usage: [],
  tokenIds: [4],
};

/**
 * A range and a host name, served without a limit but on one route.
 */
export const LAB: AccessRuleView = {
  ...WRITTEN,
  id: 3,
  kind: 'addresses',
  label: 'Lab',
  addresses: ['192.0.2.0/24', 'lab.example.org'],
  hint: null,
  routes: [
    { route: null, part: null, policy: 'allow', limits: [] },
    { route: PROTON, part: null, policy: 'block', limits: [] },
  ],
  limitScope: 'address',
  counts: {
    ...NONE,
    requests: 40,
    blocked: 5,
    addresses: 2,
    lastAt: NOW - MINUTE,
  },
  usage: [],
  tokenIds: [],
};

/**
 * A token from one address, held to 100 requests an hour on one route.
 */
export const TOKEN: AccessRuleView = {
  ...WRITTEN,
  id: 4,
  kind: 'token',
  label: 'Acme',
  addresses: ['203.0.113.9/32'],
  hint: 'wxyz',
  routes: [
    {
      route: PROTON,
      part: null,
      policy: 'limit',
      limits: [{ requests: 100, windowMs: HOUR }],
    },
  ],
  limitScope: 'rule',
  expiresAt: NOW + DAY,
  counts: NONE,
  usage: [
    {
      route: PROTON,
      part: null,
      requests: 100,
      windowMs: HOUR,
      used: 12,
      endsAt: NOW + HOUR / 2,
    },
  ],
  tokenIds: [],
};

/**
 * A token, a laboratory and everyone, over two routes.
 */
export const ACCESS: AccessResponse = {
  from: NOW - 7 * DAY,
  to: NOW,
  settings: {
    refusalMessage: null,
    defaultRefusalMessage: 'Ask its operator.',
    partName: null,
    updatedAt: null,
    changedBy: null,
  },
  routes: [
    { route: CARBON, part: null, needsToken: false },
    { route: PROTON, part: null, needsToken: false },
  ],
  rules: [TOKEN, LAB, EVERYONE],
  hosts: [
    {
      host: 'lab.example.org',
      addresses: ['198.51.100.20/32'],
      checkedAt: NOW - MINUTE,
      error: null,
    },
  ],
};

/**
 * The same, the route of carbon having two algorithms, one for tokens.
 */
export const WITH_PARTS: AccessResponse = {
  ...ACCESS,
  settings: { ...ACCESS.settings, partName: 'algorithm' },
  routes: [
    { route: CARBON, part: null, needsToken: false },
    { route: CARBON, part: 'hose', needsToken: false },
    { route: CARBON, part: 'nn', needsToken: true },
    { route: PROTON, part: null, needsToken: false },
  ],
};

/**
 * The same, with a token that opens the algorithm closed to the others.
 */
export const WITH_TOKENS: AccessResponse = {
  ...WITH_PARTS,
  rules: [
    TOKEN,
    {
      ...TOKEN,
      id: 5,
      label: 'Nightly',
      addresses: [],
      hint: 'abcd',
      routes: [{ route: CARBON, part: 'nn', policy: 'allow', limits: [] }],
      usage: [],
    },
    { ...LAB, tokenIds: [5] },
    { ...EVERYONE, tokenIds: [4, 5] },
  ],
};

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
};
