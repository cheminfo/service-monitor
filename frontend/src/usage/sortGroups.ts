import type { TableSort } from '../table/useTableQuery.ts';
import type { UsageGroup } from '../types.ts';
import { OTHER_KEY } from '../usageTypes.ts';

import { COUNT_COLUMNS } from './countColumns.ts';

/**
 * Order the values of a list.
 * @param groups - the values
 * @param sort - by `key`, or by the title of a figure
 * @returns them, ordered; `192.0.2.9` comes before `192.0.2.10`
 */
export function sortGroups(
  groups: readonly UsageGroup[],
  sort: TableSort,
): UsageGroup[] {
  const figure = COUNT_COLUMNS.find(({ title }) => title === sort.column);
  const sign = sort.isDescending ? -1 : 1;
  return groups.toSorted((a, b) => {
    if (a.key === OTHER_KEY) return 1;
    if (b.key === OTHER_KEY) return -1;
    const byKey = a.key.localeCompare(b.key, 'en', { numeric: true });
    if (figure === undefined) return sign * byKey;
    return sign * (figure.valueOf(a) - figure.valueOf(b)) || byKey;
  });
}
