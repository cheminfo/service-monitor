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
  withToken,
} from './guardedServer.ts';
import { ITEMS, serveParts } from './partsServer.ts';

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

test('a token is judged by its rule: it opens the lines that need one, not those its rule refuses', async () => {
  const store = await openStore();
  const { ask } = await serveParts(store);
  const everyone = ruleEveryone(store, [
    on(null, 'allow'),
    withToken({ route: ITEMS, part: 'full' }),
    on(ITEMS, 'block', 'quick'),
  ]);
  const { token } = await addToken(store, 'Customer', everyone);

  const full = await ask('POST', 'full', bearer(token));
  const quick = await ask('POST', 'quick', bearer(token));
  const fullAlone = await ask('POST', 'full');
  const quickAlone = await ask('POST', 'quick');

  expect([full.statusCode, quick.statusCode]).toStrictEqual([200, 401]);
  expect([fullAlone.statusCode, quickAlone.statusCode]).toStrictEqual([
    401, 403,
  ]);
  expect(quick.json()).toMatchObject({ refusal: 'tokenRefused' });
  expect(fullAlone.json()).toMatchObject({ refusal: 'tokenNeeded' });
});

test('a line that needs a token refuses the first request of any address without one', async () => {
  const store = await openStore();
  const lines = [on(null, 'allow'), withToken({ route: ITEMS, part: 'full' })];
  const network = addRule(store, 'Known', ['203.0.113.0/24'], lines);
  const elsewhere = addRule(store, 'Elsewhere', ['198.51.100.0/24'], lines);
  const { ask } = await serveParts(store);
  const { token } = await addToken(store, 'Customer', network);
  const other = await addToken(store, 'Other', elsewhere);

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
      '/items with mode full needs a token, sent as "Authorization: Bearer <token>". To use this service more, ask its operator.',
    refusal: 'tokenNeeded',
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
    [
      ITEMS,
      'full',
      'block',
      true,
      network.id,
      '"Known" serves it only with a token.',
    ],
  ]);
});

test('a line under one that needs a token needs one too, unless it says otherwise', async () => {
  const store = await openStore();
  ruleEveryone(store, [
    on(null, 'allow'),
    withToken({ route: ITEMS, part: null }),
    { route: ITEMS, part: 'quick', needsToken: false },
  ]);
  addRule(store, 'Open', ['198.51.100.7'], [on(ITEMS, 'allow')]);
  const { ask } = await serveParts(store);
  const statusOf = async (mode: string, address = '203.0.113.5') => {
    const reply = await ask('GET', mode, { 'x-forwarded-for': address });
    return reply.statusCode;
  };

  await expect(statusOf('full')).resolves.toBe(401);
  await expect(statusOf('quick')).resolves.toBe(200);
  await expect(statusOf('full', '198.51.100.7')).resolves.toBe(200);
});

test('a part of a route the scope does not have stops the server', async () => {
  const store = await openStore();

  await expect(
    serveParts(store, [{ route: '/item', part: 'full' }]),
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
