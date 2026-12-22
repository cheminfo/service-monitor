import { expect, test } from 'vitest';

import { checkAddress } from '../access/accessCounts.ts';
import type { MonitorStore } from '../store/MonitorStore.ts';

import { openStore } from './fixtures.ts';
import {
  addRule,
  addToken,
  bearer,
  everywhere,
  on,
  ruleEveryone,
} from './guardedServer.ts';
import { CLOSED, ITEMS, serveParts } from './partsServer.ts';

const MINUTE = 60_000;

test('a part of a route has its own rule, whether its parameter is in the query or in the body', async () => {
  const store = await openStore();
  ruleEveryone(store, [on(null, 'allow'), on(ITEMS, 'block', 'full')]);
  const { ask } = await serveParts(store);

  const quick = await ask('GET');
  const full = await ask('GET', 'full');
  const quickBody = await ask('POST', 'quick');
  const fullBody = await ask('POST', 'full');

  expect([quick.statusCode, quickBody.statusCode]).toStrictEqual([200, 200]);
  expect([full.statusCode, fullBody.statusCode]).toStrictEqual([403, 403]);
  expect(full.json<{ message: string }>().message).toBe(
    '203.0.113.5 may not use /items with mode full: only the addresses this service knows and the holders of a token may. To use this service more, ask its operator.',
  );
});

test('the parts of a route are counted together, but for one the rule names', async () => {
  const limits = [{ requests: 1, windowMs: MINUTE }];
  const together = await openStore();
  ruleEveryone(together, everywhere(limits));
  const apart = await openStore();
  ruleEveryone(apart, [on(null, limits), on(ITEMS, limits, 'full')]);

  await expect(statusesOf(together)).resolves.toStrictEqual([
    200, 429, 429, 429,
  ]);
  await expect(statusesOf(apart)).resolves.toStrictEqual([200, 200, 429, 429]);
});

test('what a rule says of a part comes before what it says of its route', async () => {
  const store = await openStore();
  ruleEveryone(store, [
    on(null, 'allow'),
    on(ITEMS, 'block'),
    on(ITEMS, 'allow', 'full'),
  ]);
  const { ask } = await serveParts(store);

  const quick = await ask('GET', 'quick');
  const full = await ask('GET', 'full');

  expect([quick.statusCode, full.statusCode]).toStrictEqual([403, 200]);
  expect(quick.json<{ message: string }>().message).toContain(
    'may not use /items: ',
  );
});

test('a token opens the part it was made for, and only that one', async () => {
  const store = await openStore();
  const { ask } = await serveParts(store, [
    { route: ITEMS, part: 'quick', needsToken: true },
    { route: ITEMS, part: 'full', needsToken: true },
  ]);
  const everyone = ruleEveryone(store, [on(null, 'allow')]);
  const { token } = await addToken(store, 'Customer', everyone, {
    route: ITEMS,
    part: 'full',
  });

  const full = await ask('POST', 'full', bearer(token));
  const quick = await ask('POST', 'quick', bearer(token));

  expect([full.statusCode, quick.statusCode]).toStrictEqual([200, 401]);
});

test('a part that needs a token refuses the first request of any address without one', async () => {
  const store = await openStore();
  const network = addRule(store, 'Known', ['203.0.113.0/24'], 'allow');
  const elsewhere = addRule(store, 'Elsewhere', ['198.51.100.0/24'], 'allow');
  const { ask } = await serveParts(store, CLOSED);
  const line = { route: ITEMS, part: 'full' };
  const { token } = await addToken(store, 'Customer', network, line);
  const other = await addToken(store, 'Other', elsewhere, line);

  const known = await ask('GET', 'full');
  const unknown = await ask('POST', 'full', {
    'x-forwarded-for': '198.51.100.7',
  });
  const quick = await ask('GET', 'quick');
  const customer = await ask('GET', 'full', bearer(token));
  const otherAnswer = await ask('GET', 'full', bearer(other.token));
  const wrong = await ask('GET', 'full', bearer('sat_unknown'));

  expect(known.statusCode).toBe(401);
  expect(known.headers['www-authenticate']).toBe('Bearer');
  expect(known.json()).toStrictEqual({
    statusCode: 401,
    error: 'Unauthorized',
    message:
      '/items with mode full needs a token that opens it, sent as "Authorization: Bearer <token>". To use this service more, ask its operator.',
    refusal: 'unlisted',
  });
  expect([unknown.statusCode, quick.statusCode]).toStrictEqual([401, 200]);
  expect([customer.statusCode, otherAnswer.statusCode]).toStrictEqual([
    200, 401,
  ]);
  expect(wrong.json()).toMatchObject({ refusal: 'tokenRefused' });

  const said = checkAddress(store, '203.0.113.5', Date.now());

  // "quick" is treated as its route, so it has no line of its own.
  expect(
    said.routes.map(({ route, part, verdict, needsToken, rule, reason }) => [
      route,
      part,
      verdict,
      needsToken,
      rule?.id,
      reason,
    ]),
  ).toStrictEqual([
    [
      ITEMS,
      null,
      'allow',
      false,
      network.id,
      '"Known" is served without limit.',
    ],
    [ITEMS, 'full', 'block', true, network.id, '"full" needs a token.'],
  ]);
});

test('a rule that names a part opens it without a token; one that names its route does not', async () => {
  const store = await openStore();
  addRule(store, 'Route', ['198.51.100.7'], [on(ITEMS, 'allow')]);
  ruleEveryone(store, [on(null, 'allow'), on(ITEMS, 'allow', 'full')]);
  addRule(store, 'Part', ['203.0.113.5'], [on(ITEMS, 'block', 'full')]);
  const { ask } = await serveParts(store, CLOSED);
  const statusFrom = async (address: string) => {
    const reply = await ask('GET', 'full', { 'x-forwarded-for': address });
    return reply.statusCode;
  };

  await expect(statusFrom('192.0.2.1')).resolves.toBe(200);
  await expect(statusFrom('198.51.100.7')).resolves.toBe(401);
  await expect(statusFrom('203.0.113.5')).resolves.toBe(401);

  ruleEveryone(store, [on(null, 'allow')]);

  await expect(statusFrom('192.0.2.1')).resolves.toBe(401);
});

test('a part of a route the scope does not have stops the server', async () => {
  const store = await openStore();

  await expect(
    serveParts(store, [{ route: '/item', part: 'full', needsToken: true }]),
  ).rejects.toThrow(
    'The part "full" is of /item, a route this scope does not have',
  );
});

/**
 * What is answered to a quick request, a full one, then both again.
 * @param store - the store, its rules written
 * @returns the statuses, in the order asked
 */
async function statusesOf(store: MonitorStore): Promise<number[]> {
  const { ask } = await serveParts(store);
  const statuses: number[] = [];
  for (const mode of [undefined, 'full', undefined, 'full']) {
    // eslint-disable-next-line no-await-in-loop -- the limit counts them in order
    const response = await ask('GET', mode);
    statuses.push(response.statusCode);
  }
  return statuses;
}
