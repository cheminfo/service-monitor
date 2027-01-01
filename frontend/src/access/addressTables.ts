import type { HelpContent } from 'react-cheminfo/ui';

import type { TableCells } from '../table/TableExport.tsx';
import type { AccessRule, RefusedAddress, RequestAddress } from '../types.ts';

import { refusalWords } from './accessWords.ts';

/**
 * The most addresses an export reads, which is the most the routes answer.
 */
export const EXPORT_LIMIT = 50_000;

/**
 * What the search of the addresses refused reads.
 */
export const REFUSED_HELP: HelpContent = {
  title: 'Searching the addresses',
  body: [
    'A word finds what starts with it: an address, a rule or a reason. Put ~ before it to find it anywhere.',
    'A field is searched by its name: address, rule, why, refused, busiest, served.',
  ],
  example: [
    { code: '47.82' },
    { code: 'why:~token' },
    { code: 'refused:>100 served:0' },
  ],
};

/**
 * What the search of the busiest addresses reads.
 */
export const BUSIEST_HELP: HelpContent = {
  title: 'Searching the addresses',
  body: [
    'A word finds what starts with it: an address or a rule. Put ~ before it to find it anywhere.',
    'A field is searched by its name: address, rule, requests, refused, over, 5xx.',
  ],
  example: [
    { code: '47.82' },
    { code: 'rule:~lab' },
    { code: 'requests:>1000 refused:0' },
  ],
};

/**
 * The addresses refused, as an export writes them: the times in ISO, UTC.
 * @param addresses - the addresses
 * @param rules - the rules, to name them
 * @returns the heads and the cells
 */
export function refusedCells(
  addresses: readonly RefusedAddress[],
  rules: readonly AccessRule[],
): TableCells {
  const names = namesOf(rules);
  const rows = new Array<string[]>(addresses.length);
  for (let index = 0; index < addresses.length; index++) {
    const one = addresses[index] as RefusedAddress;
    const reasons: string[] = [];
    for (const [reason, count] of Object.entries(one.byRefusal)) {
      reasons.push(`${refusalWords(reason)} ${count}`);
    }
    rows[index] = [
      one.address,
      nameOf(one.ruleId, names),
      String(one.refused),
      reasons.join(', '),
      String(one.busiestHour),
      String(one.served),
      new Date(one.firstAt).toISOString(),
      new Date(one.lastAt).toISOString(),
    ];
  }
  return {
    header: [
      'Address',
      'Rule',
      'Refused',
      'Why',
      'In its busiest hour',
      'Served',
      'First',
      'Last',
    ],
    rows,
  };
}

/**
 * The busiest addresses, as an export writes them: the times in ISO, UTC.
 * @param addresses - the addresses
 * @param rules - the rules, to name them
 * @returns the heads and the cells
 */
export function busiestCells(
  addresses: readonly RequestAddress[],
  rules: readonly AccessRule[],
): TableCells {
  const names = namesOf(rules);
  const rows = new Array<string[]>(addresses.length);
  for (let index = 0; index < addresses.length; index++) {
    const one = addresses[index] as RequestAddress;
    rows[index] = [
      one.address,
      nameOf(one.ruleId, names),
      String(one.requests),
      String(one.blocked),
      String(one.limited),
      String(one.serverErrors),
      new Date(one.lastAt).toISOString(),
    ];
  }
  return {
    header: [
      'Address',
      'Rule',
      'Requests',
      'Refused',
      'Over limit',
      '5xx',
      'Last',
    ],
    rows,
  };
}

function namesOf(rules: readonly AccessRule[]): Map<number, string> {
  const names = new Map<number, string>();
  for (const { id, label } of rules) names.set(id, label);
  return names;
}

function nameOf(ruleId: number | null, names: Map<number, string>): string {
  return ruleId === null ? 'Everyone' : (names.get(ruleId) ?? `#${ruleId}`);
}
