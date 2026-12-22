import { NOW } from '../../__tests__/fixtures.ts';
import type {
  AccessCounts,
  AccessResponse,
  AccessRuleView,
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
  parentId: null,
  isTokenKept: false,
  disabled: false,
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
};

/**
 * One address, held to 100 requests an hour on one route, all together.
 */
export const ACME: AccessRuleView = {
  ...WRITTEN,
  id: 4,
  kind: 'addresses',
  label: 'Acme',
  addresses: ['203.0.113.9/32'],
  hint: null,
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
};

/**
 * A token of the laboratory, for the algorithm closed to the others.
 */
export const NIGHTLY: AccessRuleView = {
  ...WRITTEN,
  id: 5,
  kind: 'token',
  label: 'Nightly',
  parentId: LAB.id,
  addresses: LAB.addresses,
  hint: 'abcd',
  isTokenKept: true,
  routes: [{ route: CARBON, part: 'nn', policy: 'allow', limits: [] }],
  limitScope: 'address',
  counts: { ...NONE, requests: 7, addresses: 1, lastAt: NOW - HOUR },
  usage: [],
};

/**
 * One address, a laboratory and everyone, over two routes.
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
  rules: [ACME, LAB, EVERYONE],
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
 * The same, with a token of the laboratory and a disabled one of everyone.
 */
export const WITH_TOKENS: AccessResponse = {
  ...WITH_PARTS,
  rules: [
    NIGHTLY,
    {
      ...NIGHTLY,
      id: 6,
      label: 'Course',
      parentId: EVERYONE.id,
      addresses: [],
      hint: 'efgh',
      isTokenKept: false,
      routes: [
        {
          route: CARBON,
          part: 'nn',
          policy: 'limit',
          limits: [{ requests: 20, windowMs: DAY }],
        },
      ],
      expiresAt: NOW + DAY,
      disabled: true,
      counts: NONE,
    },
    ACME,
    LAB,
    EVERYONE,
  ],
};
