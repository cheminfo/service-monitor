// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  byText,
  click,
  mount,
  textsOf,
  typeInto,
  unmountAll,
} from '../../__tests__/dom.ts';
import type { UsageGroup } from '../../types.ts';
import { UsageTable } from '../UsageTable.tsx';

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

test('a list is searched, and the export holds what matches', async () => {
  const groups: UsageGroup[] = [];
  for (let index = 1; index <= 12; index++) {
    groups.push(group(`agent-${index}`, 100 - index));
  }
  groups.push({ ...group('=cmd', 5), timed: 2, durationMs: 25 });
  const { host } = mount(<UsageTable title="Programs" groups={groups} />);

  expect(textsOf(host, '.monitor-usage__key')).toHaveLength(10);

  const field = host.querySelector<HTMLInputElement>(
    '[aria-label="Search: Programs"]',
  );
  typeInto(field, 'cmd');

  expect(textsOf(host, '.monitor-usage__key')).toStrictEqual(['=cmd']);

  click(byText(host, 'button', 'Export'));
  await vi.waitFor(() => {
    expect(document.querySelector('.delimited-text textarea')).not.toBeNull();
  });

  // The quote keeps a spreadsheet from running the cell as a formula.
  expect(
    document.querySelector<HTMLTextAreaElement>('.delimited-text textarea')
      ?.value,
  ).toBe(
    "Programs,Requests,Refused,4xx,5xx,Sent (bytes),Mean time (ms)\n'=cmd,5,0,0,0,0,12.5",
  );

  typeInto(field, 'nothing-like-it');

  expect(textsOf(host, '.monitor-note')).toStrictEqual(['Nothing matches.']);
});

function group(key: string, requests: number): UsageGroup {
  return {
    key,
    requests,
    refused: 0,
    clientErrors: 0,
    serverErrors: 0,
    bytes: 0,
    timed: 0,
    durationMs: 0,
    lastAt: 0,
  };
}
