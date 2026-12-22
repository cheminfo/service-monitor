// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  advance,
  byText,
  click,
  mount,
  textsOf,
  typeInto,
  unmountAll,
} from '../../__tests__/dom.ts';
import { NOW } from '../../__tests__/fixtures.ts';
import type { AccessStatusResponse } from '../../types.ts';
import { AccessStatus } from '../AccessStatus.tsx';

import { CARBON, PROTON } from './accessFixtures.ts';

const DAY = 24 * 60 * 60_000;

const WITHOUT_TOKEN: AccessStatusResponse = {
  address: '192.0.2.1',
  hasOwnRule: false,
  token: null,
  partName: 'algorithm',
  routes: [
    {
      route: PROTON,
      part: null,
      verdict: 'limit',
      needsToken: false,
      byToken: false,
      usage: [{ requests: 20, windowMs: DAY, used: 3, endsAt: NOW + DAY }],
    },
    {
      route: CARBON,
      part: 'nn',
      verdict: 'block',
      needsToken: true,
      byToken: false,
      usage: [],
    },
  ],
  requests: [
    { days: 1, served: 3, refused: 0 },
    { days: 7, served: 12, refused: 2 },
    { days: 30, served: 40, refused: 2 },
  ],
};

const WITH_TOKEN: AccessStatusResponse = {
  ...WITHOUT_TOKEN,
  token: {
    isAccepted: true,
    problem: null,
    route: CARBON,
    part: 'nn',
    expiresAt: null,
  },
  routes: [
    WITHOUT_TOKEN.routes[0] as AccessStatusResponse['routes'][number],
    {
      route: CARBON,
      part: 'nn',
      verdict: 'allow',
      needsToken: true,
      byToken: true,
      usage: [],
    },
  ],
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  unmountAll();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('the page says what the address may send, what it sent, and what a token adds', async () => {
  const asked: Array<string | null> = [];
  const fetcher = (async (_url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const authorization = headers.get('authorization');
    asked.push(authorization);
    return Response.json(authorization === null ? WITHOUT_TOKEN : WITH_TOKEN);
  }) as typeof fetch;
  const { host } = mount(
    <AccessStatus url="/v1/access/status" fetcher={fetcher} />,
  );
  await advance();

  expect(host.querySelector('p')?.textContent).toBe(
    'Your address is 192.0.2.1. No rule names it, so the rule of everyone applies.',
  );
  expect(textsOf(host, '.monitor-table th')).toStrictEqual([
    'Route',
    'Algorithm',
    'Access',
    'Used now',
  ]);
  expect(textsOf(host, '[data-testid="monitor-status-route"]')).toStrictEqual([
    `${PROTON}anyLimited3 of 20 / 24 h`,
    `${CARBON}nnNeeds a token—`,
  ]);
  expect(textsOf(host, '.monitor-status__counts tr')).toStrictEqual([
    'Last day3 served0 refused',
    'Last 7 days12 served2 refused',
    'Last 30 days40 served2 refused',
  ]);

  typeInto(host.querySelector('[aria-label="Token"]'), ' sat_secret ');
  click(byText(host, 'button', 'Check'));
  await advance();

  expect(asked).toStrictEqual([null, 'Bearer sat_secret']);
  expect(textsOf(host, '[data-testid="monitor-status-route"]')[1]).toBe(
    `${CARBON}nnUnlimited  by your token—`,
  );
  expect(host.querySelector('.bp6-callout')?.textContent).toBe(
    `It opens ${CARBON} with algorithm nn from this address. It never ends. The table above shows what it allows.`,
  );

  click(byText(host, 'button', 'Without it'));
  await advance();

  expect(asked).toStrictEqual([null, 'Bearer sat_secret', null]);
  expect(host.querySelector('.bp6-callout')).toBeNull();
});

test('a token refused says why, and a failed reading says so', async () => {
  let isDown = false;
  const fetcher = (async () => {
    if (isDown) return new Response('', { status: 500 });
    return Response.json({
      ...WITHOUT_TOKEN,
      token: {
        isAccepted: false,
        problem: 'This token is not for 192.0.2.1.',
        route: null,
        part: null,
        expiresAt: null,
      },
    });
  }) as typeof fetch;
  const { host } = mount(
    <AccessStatus url="/v1/access/status" fetcher={fetcher} />,
  );
  await advance();

  expect(host.querySelector('.bp6-callout')?.textContent).toBe(
    'This token is not for 192.0.2.1.',
  );

  isDown = true;
  const failed = mount(
    <AccessStatus url="/v1/access/status" fetcher={fetcher} />,
  );
  await advance();

  expect(failed.host.querySelector('.bp6-callout')?.textContent).toBe(
    'The access could not be read/v1/access/status answered 500',
  );
});
