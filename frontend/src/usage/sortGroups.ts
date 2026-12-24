import type { UsageGroup } from '../types.ts';
import { OTHER_KEY } from '../usageTypes.ts';

import { COUNT_COLUMNS } from './countColumns.ts';

/**
 * Order the values of a list.
 * @param groups - the values
 * @param column - `key`, or the title of a figure
 * @param isReversed - the values from the last, or the figures from the least
 * @returns them, ordered; `192.0.2.9` comes before `192.0.2.10`
 */
export function sortGroups(
  groups: readonly UsageGroup[],
  column: string,
  isReversed: boolean,
): UsageGroup[] {
  const figure = COUNT_COLUMNS.find(({ title }) => title === column);
  const sign = isReversed ? -1 : 1;
  return groups.toSorted((a, b) => {
    if (a.key === OTHER_KEY) return 1;
    if (b.key === OTHER_KEY) return -1;
    const byKey = a.key.localeCompare(b.key, 'en', { numeric: true });
    if (figure === undefined) return sign * byKey;
    return sign * (figure.valueOf(b) - figure.valueOf(a)) || byKey;
  });
}
