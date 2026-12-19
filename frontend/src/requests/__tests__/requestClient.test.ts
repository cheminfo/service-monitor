import { expect, test } from 'vitest';

import { createMonitorClient } from '../../apiClient.ts';
import type { AccessRuleInput } from '../../types.ts';

interface Asked {
  url: string;
  method: string;
  body: unknown;
}

/**
 * A client whose fetch records what it is asked and answers with `answer`.
 * @param answer - what each address answers
 * @returns the client, and what it asked
 */
function recordingClient(answer: (url: string) => Response) {
  const asked: Asked[] = [];
  const client = createMonitorClient('/v1/monitor', (input, init) => {
    const url = typeof input === 'string' ? input : 'not a string';
    asked.push({
      url,
      method: init?.method ?? 'GET',
      body:
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as unknown)
          : null,
    });
    return Promise.resolve(answer(url));
  });
  return { client, asked };
}

test('the statistics, the busiest addresses and the rules are read with their period', async () => {
  const { client, asked } = recordingClient(() => Response.json({}));

  await client.requestStats({ from: 100, to: 200, ruleId: 3 });
  await client.requestAddresses({ from: 100, to: 200, limit: 20 });
  await client.access({ from: 100, to: 200 });
  await client.checkAddress('2001:db8::1');
  await client.requests({ source: '', access: 'blocked' });

  expect(asked).toStrictEqual([
    {
      url: '/v1/monitor/requests/stats?from=100&to=200&ruleId=3',
      method: 'GET',
      body: null,
    },
    {
      url: '/v1/monitor/requests/addresses?from=100&to=200&limit=20',
      method: 'GET',
      body: null,
    },
    { url: '/v1/monitor/access?from=100&to=200', method: 'GET', body: null },
    {
      url: '/v1/monitor/access/decision?address=2001%3Adb8%3A%3A1',
      method: 'GET',
      body: null,
    },
    {
      url: '/v1/monitor/requests?access=blocked&source=',
      method: 'GET',
      body: null,
    },
  ]);
});

test('a rule is added, changed and removed, and a removal answers nothing', async () => {
  const { client, asked } = recordingClient((url) =>
    url.endsWith('/rules/7') && asked.at(-1)?.method === 'DELETE'
      ? new Response(null, { status: 204 })
      : Response.json({ id: 7 }),
  );
  const input: AccessRuleInput = {
    kind: 'addresses',
    label: 'Lab',
    addresses: ['192.0.2.0/24'],
    routes: [{ route: null, policy: 'allow' }],
  };

  await expect(client.addRule(input)).resolves.toStrictEqual({ id: 7 });
  await expect(client.changeRule(7, input)).resolves.toStrictEqual({ id: 7 });
  await expect(client.removeRule(7)).resolves.toBeUndefined();

  await client.changeAccessSettings({ refusalMessage: 'Ask us.' });

  expect(asked).toStrictEqual([
    { url: '/v1/monitor/access/rules', method: 'POST', body: input },
    { url: '/v1/monitor/access/rules/7', method: 'PUT', body: input },
    { url: '/v1/monitor/access/rules/7', method: 'DELETE', body: null },
    {
      url: '/v1/monitor/access/settings',
      method: 'PUT',
      body: { refusalMessage: 'Ask us.' },
    },
  ]);
});

test('a refused change says the server sentence', async () => {
  const { client } = recordingClient(() =>
    Response.json(
      {
        message: '192.0.2.0/24 is already in the rule "Lab": change that one.',
      },
      { status: 409 },
    ),
  );

  await expect(
    client.addRule({
      kind: 'addresses',
      label: 'Scanner',
      addresses: ['192.0.2.0/24'],
      routes: [{ route: null, policy: 'block' }],
    }),
  ).rejects.toThrow(
    '/v1/monitor/access/rules answered 409: 192.0.2.0/24 is already in the rule "Lab": change that one.',
  );
});
