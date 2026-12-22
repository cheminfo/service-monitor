import { expect, test } from 'vitest';

import { choicesOf, limitTree } from '../limitTree.ts';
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
    lines.map(({ row, strokes, withRoute }) => [
      row.route,
      row.part,
      withRoute,
      ...strokes,
    ]),
  ).toStrictEqual([
    [null, null, false],
    ['/carbon', null, false, 'branch'],
    ['/carbon', 'hose', false, 'pass', 'branch'],
    ['/carbon', 'nn', false, 'pass', 'end'],
    ['/proton', null, false, 'end'],
    ['/proton', 'spinus', false, 'blank', 'end'],
  ]);
});

test('a part whose route has no line stands under every route, named with it', () => {
  const lines = limitTree([
    rowOf(null, null),
    rowOf('/proton', null),
    rowOf('/carbon', 'nn'),
  ]);

  expect(
    lines.map(({ row, strokes, withRoute }) => [
      row.route,
      row.part,
      withRoute,
      ...strokes,
    ]),
  ).toStrictEqual([
    [null, null, false],
    ['/carbon', 'nn', true, 'branch'],
    ['/proton', null, false, 'end'],
  ]);
});

test('a line is offered to follow the one above it, and the first one to refuse', () => {
  const own = ['block Refused', 'limit At most', 'allow Unlimited'];

  expect(wordsOf(choicesOf('carbon'))).toStrictEqual([
    'none As carbon',
    ...own,
  ]);
  expect(wordsOf(choicesOf(undefined))).toStrictEqual(own);
});

function wordsOf(choices: ReturnType<typeof choicesOf>): string[] {
  const words: string[] = [];
  for (const choice of choices) words.push(`${choice.policy} ${choice.words}`);
  return words;
}

function rowOf(route: string | null, part: string | null): RouteDraft {
  return {
    route,
    part,
    needsToken: null,
    policy: 'none',
    limits: {},
  };
}
