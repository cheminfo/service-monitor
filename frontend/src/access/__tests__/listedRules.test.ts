import { expect, test } from 'vitest';

import type { AccessRuleView } from '../../types.ts';
import { listedRules } from '../listedRules.ts';

import { ACME, EVERYONE, LAB, NIGHTLY } from './accessFixtures.ts';

function labelsOf(rules: readonly AccessRuleView[]): string[] {
  const labels: string[] = [];
  for (const rule of listedRules(rules)) labels.push(rule.label);
  return labels;
}

test('Everyone comes first, then the rules by name, without the tokens', () => {
  expect(labelsOf([NIGHTLY, LAB, ACME, EVERYONE])).toStrictEqual([
    'Everyone',
    'Acme',
    'Lab',
  ]);
});

test('a disabled rule keeps its place', () => {
  const disabled = { ...ACME, disabled: true };

  expect(labelsOf([LAB, EVERYONE, disabled])).toStrictEqual([
    'Everyone',
    'Acme',
    'Lab',
  ]);
});

test('names compare without case and with their numbers', () => {
  const rules = [
    { ...LAB, id: 10, label: 'lab 10' },
    { ...LAB, id: 11, label: 'Lab 9' },
    { ...ACME, id: 12, label: 'acme' },
    EVERYONE,
  ];

  expect(labelsOf(rules)).toStrictEqual([
    'Everyone',
    'acme',
    'Lab 9',
    'lab 10',
  ]);
});
