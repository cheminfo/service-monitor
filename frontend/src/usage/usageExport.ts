import type { HelpContent } from 'react-cheminfo/ui';

import type { TableCells } from '../table/TableExport.tsx';
import { safeCell } from '../table/safeCell.ts';
import type { UsageGroup } from '../types.ts';

import { keyName } from './usageWords.ts';

/**
 * What the search of a list of the month reads.
 */
export const USAGE_HELP: HelpContent = {
  title: 'Searching a list',
  body: [
    'A word finds the values that hold it. Put - before it to leave them out.',
    'A figure is searched by its name: requests, refused, clientErrors, serverErrors, bytes.',
  ],
  example: [{ code: 'bot' }, { code: 'requests:>100 refused:0' }],
};

/**
 * A list of the month, as an export writes it: the sizes in bytes and the
 * times in milliseconds.
 * @param groups - the values
 * @param head - the head of the first column
 * @param none - what the requests without a value are called
 * @returns the heads and the cells
 */
export function usageCells(
  groups: readonly UsageGroup[],
  head: string,
  none: string,
): TableCells {
  const rows = new Array<string[]>(groups.length);
  for (let index = 0; index < groups.length; index++) {
    const group = groups[index] as UsageGroup;
    const { key, requests, refused, clientErrors, serverErrors } = group;
    const { bytes, timed, durationMs } = group;
    rows[index] = [
      safeCell(keyName(key, none)),
      String(requests),
      String(refused),
      String(clientErrors),
      String(serverErrors),
      String(bytes),
      timed === 0 ? '' : (durationMs / timed).toFixed(1),
    ];
  }
  return {
    header: [
      head,
      'Requests',
      'Refused',
      '4xx',
      '5xx',
      'Sent (bytes)',
      'Mean time (ms)',
    ],
    rows,
  };
}
