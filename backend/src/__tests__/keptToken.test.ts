import { DatabaseSync } from 'node:sqlite';

import Fastify from 'fastify';
import { expect, test } from 'vitest';

import { serviceMonitorPlugin } from '../plugin.ts';
import { MonitorStore } from '../store/MonitorStore.ts';
import type { AccessResponse } from '../types.ts';

import { openStore, temporaryFile } from './fixtures.ts';
import { FULL, addRule, addToken, serve } from './guardedServer.ts';

const RULES = '/v1/monitor/access/rules';

test('a token is read again by its id, and never with the rules', async () => {
  const store = await openStore();
  const lab = addRule(store, 'Lab', ['203.0.113.0/24'], 'allow');
  const fastify = await serve(store, { parts: FULL });
  const { token, rule } = await addToken(store, 'Alice', lab);
  const read = await fastify.inject(`${RULES}/${rule.id}/token`);
  const ofRule = await fastify.inject(`${RULES}/${lab.id}/token`);
  const list = await fastify.inject('/v1/monitor/access');

  expect(read.statusCode).toBe(200);
  expect(read.json()).toStrictEqual({ token });
  expect(read.headers['cache-control']).toBe('no-store');
  expect(ofRule.statusCode).toBe(404);
  expect(ofRule.json<Error>().message).toBe(`No token has the id ${lab.id}.`);
  expect(list.body).not.toContain(token);

  const kept: Array<[string, boolean]> = [];
  for (const one of list.json<AccessResponse>().rules) {
    kept.push([one.label, one.isTokenKept]);
  }

  expect(kept).toStrictEqual([
    ['Alice', true],
    ['Lab', false],
    ['Everyone', false],
  ]);
});

test('a token created before tokens were kept still opens its line, but is not read again', async () => {
  const path = temporaryFile();
  const store = await MonitorStore.open(path);
  const lab = addRule(store, 'Lab', ['203.0.113.0/24'], 'allow');
  const fastify = await serve(store, { parts: FULL });
  const { rule } = await addToken(store, 'Alice', lab);
  const database = new DatabaseSync(path);
  database.exec('UPDATE access_rules SET token = NULL');
  database.close();
  const read = await fastify.inject(`${RULES}/${rule.id}/token`);

  expect(read.statusCode).toBe(409);
  expect(read.json<Error>().message).toBe(
    'This token was created before tokens were kept: create another one.',
  );
});

test('reading a token takes the right to change the rules', async () => {
  const store = await openStore();
  const fastify = Fastify();
  const guarded: Array<[string, unknown]> = [];
  fastify.addHook('onRoute', ({ method, url, config }) => {
    if (url.endsWith('/token')) guarded.push([String(method), config]);
  });
  await fastify.register(serviceMonitorPlugin, {
    store,
    dataDirectory: '.',
    accessChangeConfig: { accountRole: 'write' },
  });
  await fastify.close();

  expect(guarded[0]).toStrictEqual([
    'GET',
    expect.objectContaining({ accountRole: 'write' }),
  ]);
});
