import { expect, test } from 'vitest';

import { OPERATOR_PAGE_IDS, isOperatorPage } from '../pages.ts';

test('the operator has two pages, in the order its menu lists them', () => {
  expect(OPERATOR_PAGE_IDS).toStrictEqual(['system', 'accounts']);
});

test('a page of the operator is told from any other name', () => {
  const names = [
    'system',
    'accounts',
    'about',
    'System',
    '/system',
    'systems',
    '',
    null,
    undefined,
  ];
  const answers: Record<string, boolean> = {};
  for (const name of names) {
    answers[String(name)] = isOperatorPage(name);
  }

  expect(answers).toStrictEqual({
    system: true,
    accounts: true,
    about: false,
    System: false,
    '/system': false,
    systems: false,
    '': false,
    null: false,
    undefined: false,
  });
});
