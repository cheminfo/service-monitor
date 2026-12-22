import { expect, test } from 'vitest';

import { checkAddress } from '../access/accessCounts.ts';
import { hashToken } from '../access/accessToken.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';
import {
  FULL,
  addRule,
  addToken,
  bearer,
  checked,
  from,
  on,
  ruleEveryone,
  serve,
  withToken,
} from './guardedServer.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ITEMS = '/api/items/:id';
const LAB = ['203.0.113.0/24'];

test('a token is judged by its rule, from its addresses, within its limits', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, 'allow')]);
  const limits = [{ requests: 2, windowMs: HOUR }];
  const lab = addRule(store, 'Lab', LAB, [
    on(null, 'allow'),
    on(ITEMS, limits),
    withToken({ route: ITEMS, part: 'full' }),
  ]);
  const fastify = await serve(store, { parts: FULL });
  const { token, rule } = await addToken(store, 'Alice', lab);
  const status = async (
    address: string,
    headers = bearer(token),
    url?: string,
  ) => {
    const response = await fastify.inject(from(address, headers, url));
    return response.statusCode;
  };

  expect(rule).toMatchObject({
    kind: 'token',
    parentId: lab.id,
    addresses: LAB,
    limitScope: 'address',
    expiresAt: null,
    disabled: false,
    routes: [],
  });
  await expect(status('203.0.113.5', {})).resolves.toBe(401);
  await expect(status('203.0.113.5')).resolves.toBe(200);
  await expect(status('203.0.113.5')).resolves.toBe(200);
  // Each address is counted alone, as its rule says.
  await expect(status('203.0.113.6')).resolves.toBe(200);

  const past = await fastify.inject(from('203.0.113.5', bearer(token)));

  expect(past.statusCode).toBe(429);
  expect(past.json()).toMatchObject({
    refusal: 'limit',
    message: expect.stringMatching(/^This token sent more than 2 requests/),
  });

  // From elsewhere it is refused, on every route.
  await expect(status('198.51.100.7')).resolves.toBe(401);
  await expect(status('198.51.100.7', undefined, '/api/heavy')).resolves.toBe(
    401,
  );

  // Its rule changed, it follows at once.
  const blocked = [on(null, 'allow'), on(ITEMS, 'block')];
  changeLab(store, lab.id, blocked);

  await expect(status('203.0.113.6')).resolves.toBe(401);

  changeLab(store, lab.id, [on(null, 'allow')]);

  await expect(status('203.0.113.5')).resolves.toBe(200);
});

test('a token is refused when it, or its rule, has ended or is disabled', async () => {
  const store = await openStore();
  const now = Date.now();
  const lab = addRule(store, 'Lab', LAB, 'allow');
  const old = addRule(store, 'Old', ['203.0.113.0/25'], 'allow', {
    expiresAt: now - 1,
  });
  const shut = addRule(store, 'Shut', ['203.0.113.0/26'], 'allow');
  const fastify = await serve(store, { parts: FULL });
  const tokens = [
    await addToken(store, 'Ended', lab, { expiresAt: now - 1 }),
    await addToken(store, 'Off', lab),
    await addToken(store, 'Of old', old),
    await addToken(store, 'Of shut', shut),
  ];
  store.access.rules.disable(tokens[1]?.rule.id ?? 0, true, null, now);
  store.access.rules.disable(shut.id, true, null, now);
  const reasons: string[] = [];
  for (const token of [...tokens.map(({ token }) => token), 'sat_unknown']) {
    /* eslint-disable no-await-in-loop -- one request after the other */
    const response = await fastify.inject(from('203.0.113.5', bearer(token)));

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.json()).toStrictEqual({
      statusCode: 401,
      error: 'Unauthorized',
      message:
        'This token does not open /api/items/:id from 203.0.113.5: it is unknown, has ended, is disabled, or is not taken from this address. To use this service more, ask its operator.',
      refusal: 'tokenRefused',
    });

    reasons.push(await reasonOf(store, '203.0.113.5', token));
    /* eslint-enable no-await-in-loop */
  }

  expect(reasons).toStrictEqual([
    'The token "Ended", or its rule, has ended.',
    'The token "Off", or its rule, is disabled.',
    'The token "Of old", or its rule, has ended.',
    'The token "Of shut", or its rule, is disabled.',
    'This token is not known.',
  ]);

  // A header meant for the host is not one of our tokens.
  const other = await fastify.inject(
    from('203.0.113.5', bearer('secret'), '/api/items/7'),
  );

  expect(other.statusCode).toBe(200);

  store.access.rules.disable(shut.id, false, null, now);
  const again = await fastify.inject(
    from('203.0.113.5', bearer(tokens[3]?.token ?? '')),
  );

  expect(again.statusCode).toBe(200);
});

test('a rule naming the address more closely than the token’s rule keeps its refusal', async () => {
  const store = await openStore();
  const lab = addRule(store, 'Lab', LAB, 'allow');
  addRule(
    store,
    'Kiosk',
    ['203.0.113.5'],
    [on(null, 'allow'), on(ITEMS, 'block')],
  );
  addRule(store, 'Office', ['203.0.113.6'], [on(null, 'allow')]);
  addRule(store, 'Bots', ['198.51.100.0/24'], 'block');
  const partner = addRule(store, 'Partner', ['198.51.100.7'], 'allow');
  const fastify = await serve(store, { parts: FULL });
  const { token } = await addToken(store, 'Alice', lab);
  const ofPartner = await addToken(store, 'Bob', partner);
  const status = async (address: string, sent = token) => {
    const response = await fastify.inject(from(address, bearer(sent)));
    return response.statusCode;
  };

  await expect(status('203.0.113.5')).resolves.toBe(401);
  await expect(reasonOf(store, '203.0.113.5', token)).resolves.toBe(
    '"Kiosk" is refused, with a token too.',
  );
  // A rule that says nothing of the route lets the token through.
  await expect(status('203.0.113.6')).resolves.toBe(200);
  // A rule less specific than the token's does not stop it.
  await expect(status('198.51.100.7', ofPartner.token)).resolves.toBe(200);
});

function changeLab(
  store: MonitorStore,
  id: number,
  routes: Array<ReturnType<typeof on>>,
) {
  const rule = checked({
    kind: 'addresses',
    label: 'Lab',
    addresses: LAB,
    routes,
  });
  store.access.rules.change(id, rule, null, Date.now());
}

async function reasonOf(store: MonitorStore, address: string, token: string) {
  const tokenHash = await hashToken(token);
  const said = checkAddress(store, address, Date.now(), tokenHash);
  // A part said the same as its route is not listed apart.
  const full =
    said.routes.find(({ part }) => part === 'full') ??
    said.routes.find(({ route }) => route === ITEMS);
  return full?.reason ?? '';
}
