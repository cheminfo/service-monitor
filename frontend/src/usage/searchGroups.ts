import { filter } from 'smart-array-filter';

import type { UsageGroup } from '../types.ts';

/**
 * The values of a list a search finds, with the syntax of smart-array-filter:
 * `bot requests:>100`.
 * @param groups - the values
 * @param text - what is searched; every value when blank
 * @returns them, in their order
 */
export function searchGroups(
  groups: readonly UsageGroup[],
  text: string,
): UsageGroup[] {
  // The colons of an IPv6 address name no field.
  const keywords = text
    .trim()
    .replaceAll(
      /(?<=^|\s)[\da-f]*:[\d.:a-f]*(?=\s|$)/gi,
      (address) => `key:${address}`,
    );
  return keywords === '' ? [...groups] : filter([...groups], { keywords });
}
