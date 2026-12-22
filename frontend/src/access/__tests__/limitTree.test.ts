import { expect, test } from 'vitest';

import { choiceOf, choicesOf, limitTree } from '../limitTree.ts';
import type { RouteDraft } from '../ruleDraft.ts';

test('each part is drawn under its route, whatever the order of the rows', () => {
  const lines = limitTree([
    rowOf(null, null),
    rowOf('/carbon', null),
    rowOf('/carbon', 'hose'),
    rowOf('/proton', null),
    rowOf('/proton', 'spinus'),
    rowOf('/carbon', 'nn'),
  ]);

  expect(
    lines.map(({ row, strokes }) => [row.route, row.part, ...strokes]),
  ).toStrictEqual([
    [null, null],
    ['/carbon', null, 'branch'],
    ['/carbon', 'hose', 'pass', 'branch'],
    ['/carbon', 'nn', 'pass', 'end'],
    ['/proton', null, 'end'],
    ['/proton', 'spinus', 'blank', 'end'],
  ]);
});

test('a line is offered to follow the one above it, and the first one to refuse', () => {
  const row = { needsToken: false };
  const own = ['block Refused', 'limit At most', 'allow Unlimited'];

  expect(wordsOf(choicesOf(row, 'carbon'))).toStrictEqual([
    'none As carbon',
    ...own,
  ]);
  expect(wordsOf(choicesOf(row, undefined))).toStrictEqual(own);
});

test('a part that needs a token has limits for token holders, or for everybody', () => {
  const choices = choicesOf({ needsToken: true }, 'carbon');

  expect(wordsOf(choices)).toStrictEqual([
    'token-block With a token, as carbon',
    'token-limit With a token, at most',
    'token-allow With a token, unlimited',
    'limit Without a token, at most',
    'allow Without a token, unlimited',
  ]);
  expect(choices[1]?.change).toStrictEqual({
    policy: 'limit',
    tokenOnly: true,
  });
});

test('a row shows the choice it is set to', () => {
  const nn = { needsToken: true, tokenOnly: true };

  expect([
    choiceOf({ ...nn, policy: 'none' }),
    choiceOf({ ...nn, policy: 'block' }),
    choiceOf({ ...nn, policy: 'limit' }),
    choiceOf({ ...nn, policy: 'limit', tokenOnly: false }),
    choiceOf({ needsToken: false, tokenOnly: false, policy: 'none' }),
  ]).toStrictEqual([
    'token-block',
    'token-block',
    'token-limit',
    'limit',
    'none',
  ]);
});

function wordsOf(choices: ReturnType<typeof choicesOf>): string[] {
  const words: string[] = [];
  for (const choice of choices) words.push(`${choice.id} ${choice.words}`);
  return words;
}

function rowOf(route: string | null, part: string | null): RouteDraft {
  return {
    route,
    part,
    needsToken: false,
    tokenOnly: false,
    policy: 'none',
    limits: {},
  };
}
