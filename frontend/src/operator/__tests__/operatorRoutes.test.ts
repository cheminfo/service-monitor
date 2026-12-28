import { pageMetaFor } from 'react-cheminfo/core';
import { expect, test } from 'vitest';

import { operatorRoutes } from '../operatorRoutes.ts';

test('the operator’s pages are titled in English, and never indexed', () => {
  expect(operatorRoutes()).toStrictEqual([
    {
      path: '/system',
      title: 'System',
      description:
        'The health of the server, its logs, its requests and who may send them.',
      indexed: false,
      prefix: true,
    },
    {
      path: '/accounts',
      title: 'Accounts',
      description: 'The accounts that sign in here.',
      indexed: false,
    },
  ]);
});

test('the words come from the chrome of the language of the page', () => {
  const asked: string[][] = [];
  const french: Record<string, string> = {
    'operator.system': 'Système',
    'operator.systemNote': 'L’état du serveur.',
    'account.accounts': 'Comptes',
    'operator.accountsNote': 'Les comptes qui se connectent ici.',
  };

  const routes = operatorRoutes({
    or: (key, fallback) => {
      asked.push([key, fallback]);
      return french[key] ?? fallback;
    },
  });

  expect(asked).toStrictEqual([
    ['operator.system', 'System'],
    [
      'operator.systemNote',
      'The health of the server, its logs, its requests and who may send them.',
    ],
    ['account.accounts', 'Accounts'],
    ['operator.accountsNote', 'The accounts that sign in here.'],
  ]);
  expect([
    routes[0]?.title,
    routes[0]?.description,
    routes[1]?.title,
    routes[1]?.description,
  ]).toStrictEqual([
    'Système',
    'L’état du serveur.',
    'Comptes',
    'Les comptes qui se connectent ici.',
  ]);
});

test('the System page answers every section below it, and the Accounts page only itself', () => {
  const routes = [
    { path: '/', title: 'The tool', description: 'What the site is for.' },
    ...operatorRoutes(),
  ];

  expect(pageMetaFor(routes, '/system').title).toBe('System');
  expect(pageMetaFor(routes, '/system/logs').title).toBe('System');
  expect(pageMetaFor(routes, '/accounts').title).toBe('Accounts');
  expect(pageMetaFor(routes, '/accounts/luc').path).toBe('/');
});
