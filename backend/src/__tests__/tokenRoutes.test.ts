import Fastify from 'fastify';
import { expect, test } from 'vitest';

import { registerAccessStatus } from '../access/accessStatus.ts';
import type {
  AccessResponse,
  AccessRule,
  AccessStatusResponse,
  CreatedAccessToken,
  RequestsResponse,
} from '../types.ts';

import { openStore } from './fixtures.ts';
import {
  FULL,
  addRule,
  addToken,
  bearer,
  from,
  on,
  serve,
} from './guardedServer.ts';

const DAY = 24 * 60 * 60_000;
const ITEMS = '/api/items/:id';
const RULES = '/v1/monitor/access/rules';

test('the routes create, show, disable and remove the tokens of a rule', async () => {
  const store = await openStore();
  const lab = addRule(
    store,
    'Lab',
    ['203.0.113.0/24'],
    [on(null, 'allow'), on(ITEMS, [{ requests: 10, windowMs: DAY }])],
  );
  const bots = addRule(store, 'Bots', ['198.51.100.0/24'], 'block');
  const fastify = await serve(store, { parts: FULL });
  const create = (payload: object, id = lab.id) =>
    fastify.inject({ method: 'POST', url: `${RULES}/${id}/tokens`, payload });
  const created = await create({ label: 'Alice', route: ITEMS, part: 'full' });
  const { token, ...rule } = created.json<CreatedAccessToken>();

  expect(created.statusCode).toBe(201);
  expect(created.headers['cache-control']).toBe('no-store');
  expect(token).toMatch(/^sat_[\w-]{43}$/);
  expect(rule).toMatchObject({
    kind: 'token',
    label: 'Alice',
    parentId: lab.id,
    hint: token.slice(-4),
    expiresAt: null,
    disabled: false,
    changedBy: 'alice',
    routes: [{ route: ITEMS, part: 'full', policy: 'limit' }],
  });

  const refusals: Array<[number, string]> = [];
  for (const [payload, id] of [
    [{ label: ' ', route: ITEMS, part: 'full' }, lab.id],
    [{ label: 'Bob', route: ITEMS, part: 'quick' }, lab.id],
    [{ label: 'Bob', route: ITEMS, part: 'full' }, bots.id],
    [{ label: 'Bob', route: ITEMS, part: 'full' }, rule.id],
  ] as const) {
    // eslint-disable-next-line no-await-in-loop -- one request after the other
    const refused = await create(payload, id);
    refusals.push([refused.statusCode, refused.json<Error>().message]);
  }

  expect(refusals).toStrictEqual([
    [400, 'A token needs a name saying whose it is.'],
    [409, '/api/items/:id with quick does not need a token.'],
    [
      409,
      '"Bots" allows nothing else on /api/items/:id, so a token would open nothing: say what it allows there first.',
    ],
    [404, `No rule that can have a token has the id ${rule.id}.`],
  ]);

  await fastify.inject(from('203.0.113.1', bearer(token)));
  await fastify.inject(from('203.0.113.2', bearer(token)));

  await expect
    .poll(() => store.requests.page({ ruleId: rule.id }).requests.length)
    .toBe(2);

  const answer = await fastify.inject('/v1/monitor/access');
  const access = answer.json<AccessResponse>();

  expect(answer.body).not.toContain(token);
  expect(access.routes).toStrictEqual([
    { route: '/api/heavy', part: null, needsToken: false },
    { route: ITEMS, part: null, needsToken: false },
    { route: ITEMS, part: 'full', needsToken: true },
  ]);
  expect(access.rules.find(({ id }) => id === rule.id)).toMatchObject({
    label: 'Alice',
    counts: { requests: 2, addresses: 2, blocked: 0 },
  });

  const listed = await fastify.inject(`/v1/monitor/requests?ruleId=${rule.id}`);

  expect(listed.json<RequestsResponse>().requests[0]?.rule).toStrictEqual({
    label: 'Alice',
    isToken: true,
  });

  const disable = (id: number, disabled: boolean) =>
    fastify.inject({
      method: 'PATCH',
      url: `${RULES}/${id}`,
      payload: { disabled },
    });
  const disabled = await disable(rule.id, true);

  expect(disabled.json<AccessRule>()).toMatchObject({
    id: rule.id,
    disabled: true,
  });

  const refused = await fastify.inject(from('203.0.113.1', bearer(token)));
  const everyone = await disable(1, true);

  expect([refused.statusCode, everyone.statusCode]).toStrictEqual([401, 404]);

  const removed = await fastify.inject({
    method: 'DELETE',
    url: `${RULES}/${lab.id}`,
  });

  expect(removed.statusCode).toBe(204);
  // Its tokens went with it.
  expect(store.access.rules.list().map(({ label }) => label)).toStrictEqual([
    'Everyone',
    'Bots',
  ]);
});

test('the status route tells a client what its address and its token may do', async () => {
  const store = await openStore();
  const lab = addRule(store, 'Lab', ['203.0.113.0/24'], 'allow');
  const guarded = await serve(store, { parts: FULL });
  const { token } = await addToken(store, 'Alice', lab, {
    expiresAt: Date.now() + DAY,
  });
  await guarded.inject(from('203.0.113.5', {}, '/api/items/7'));
  await guarded.inject(from('203.0.113.5'));

  await expect
    .poll(() => store.requests.page({ address: '203.0.113.5' }).requests.length)
    .toBe(2);

  const fastify = Fastify({ trustProxy: true });
  registerAccessStatus(fastify, { store });
  const ask = async (address: string, headers = {}) => {
    const reply = await fastify.inject({
      url: '/access/status',
      headers: { 'x-forwarded-for': address, ...headers },
    });
    return reply.json<AccessStatusResponse>();
  };

  const alone = await ask('203.0.113.5');

  expect(alone).toMatchObject({
    address: '203.0.113.5',
    hasOwnRule: true,
    token: null,
    requests: [
      { days: 1, served: 1, refused: 1 },
      { days: 7, served: 1, refused: 1 },
      { days: 30, served: 1, refused: 1 },
    ],
  });
  expect(
    alone.routes.map(({ route, part, verdict, byToken }) => [
      route,
      part,
      verdict,
      byToken,
    ]),
  ).toStrictEqual([
    ['/api/heavy', null, 'allow', false],
    [ITEMS, null, 'allow', false],
    [ITEMS, 'full', 'block', false],
  ]);

  const withToken = await ask('203.0.113.5', bearer(token));

  expect(withToken.token).toMatchObject({
    isAccepted: true,
    problem: null,
    route: ITEMS,
    part: 'full',
  });
  expect(withToken.routes[2]).toMatchObject({
    verdict: 'allow',
    byToken: true,
  });

  const elsewhere = await ask('192.0.2.1', bearer(token));

  expect(elsewhere).toMatchObject({
    hasOwnRule: false,
    token: { isAccepted: false, problem: 'This token is not for 192.0.2.1.' },
    requests: [{ days: 1, served: 0, refused: 0 }, {}, {}],
  });
  expect(JSON.stringify(elsewhere)).not.toContain('Alice');
});
