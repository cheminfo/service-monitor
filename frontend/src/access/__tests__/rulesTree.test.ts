import { expect, test } from 'vitest';

import { NOW } from '../../__tests__/fixtures.ts';
import { routeNames } from '../routeNames.ts';
import { isOff, limitsWords, rulesTree } from '../rulesTree.ts';

import { ACCESS, CARBON, LAB, NIGHTLY, PROTON } from './accessFixtures.ts';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

test('the tree goes from a request to each rule, its lines in the order they are tried, and what each gives; a token is counted on its rule', () => {
  const root = rulesTree(
    [...ACCESS.rules, NIGHTLY],
    ACCESS.routes,
    routeNames([CARBON, PROTON]),
  );
  const rules: unknown[] = [];
  for (const rule of root.children) {
    const lines: unknown[] = [];
    for (const line of rule.children) {
      const [outcome] = line.children;
      lines.push([line.key, line.place, outcome.said.policy]);
    }
    rules.push([rule.key, rule.rule.label, rule.tokens, lines]);
  }

  expect(root.requests).toBe(1340);
  expect(rules).toStrictEqual([
    ['rule 1', 'Everyone', 0, [['line 1 every route', 'Every route', 'limit']]],
    ['rule 4', 'Acme', 0, [[`line 4 ${PROTON}`, 'proton', 'limit']]],
    [
      'rule 3',
      'Lab',
      1,
      [
        [`line 3 ${PROTON}`, 'proton', 'block'],
        ['line 3 every route', 'Everything else', 'allow'],
      ],
    ],
  ]);
});

test('the limits are written the shortest window first', () => {
  expect(
    limitsWords([
      { requests: 20, windowMs: DAY },
      { requests: 1500, windowMs: 5 * MINUTE },
    ]),
  ).toBe('1,500 / 5 min · 20 / 24 h');
  expect(limitsWords([])).toBe('');
});

test('a rule is off when it is disabled or has ended', () => {
  expect(isOff(LAB, NOW)).toBe(false);
  expect(isOff({ ...LAB, disabled: true }, NOW)).toBe(true);
  expect(isOff({ ...LAB, expiresAt: NOW }, NOW)).toBe(true);
  expect(isOff({ ...LAB, expiresAt: NOW + 1 }, NOW)).toBe(false);
});
