import { EVERYONE } from '../access/accessInput.ts';
import { parseAddress } from '../access/addressRange.ts';
import type { RefusedAddress } from '../refusalTypes.ts';
import type { RequestAddress } from '../requestTypes.ts';

import type { PickOptions, RowColumn } from './pickRows.ts';

/**
 * The names of the rules, by their id.
 */
export type RuleNames = ReadonlyMap<number, string>;

/**
 * How the busiest addresses are searched and ordered.
 * @param names - the names of the rules
 * @returns the columns
 */
export function busiestColumns(names: RuleNames): PickOptions<RequestAddress> {
  return {
    columns: {
      ...namedColumns(names),
      requests: figure((row) => row.requests),
      blocked: figure((row) => row.blocked),
      limited: figure((row) => row.limited),
      serverErrors: figure((row) => row.serverErrors),
      lastAt: figure((row) => row.lastAt),
    },
    defaultFields: ['address', 'rule'],
    fieldsAliases: {
      refused: ['blocked'],
      over: ['limited'],
      '5xx': ['serverErrors'],
    },
  };
}

/**
 * How the addresses refused are searched and ordered.
 * @param names - the names of the rules
 * @returns the columns
 */
export function refusedColumns(names: RuleNames): PickOptions<RefusedAddress> {
  return {
    columns: {
      ...namedColumns(names),
      refused: figure((row) => row.refused),
      why: {
        type: 'TEXT',
        valueOf: (row) => Object.keys(row.byRefusal).toSorted().join(' '),
      },
      busiestHour: figure((row) => row.busiestHour),
      served: figure((row) => row.served),
      firstAt: figure((row) => row.firstAt),
      lastAt: figure((row) => row.lastAt),
    },
    defaultFields: ['address', 'rule', 'why'],
    fieldsAliases: { busiest: ['busiestHour'] },
  };
}

interface NamedAddress {
  address: string;
  ruleId: number | null;
}

function namedColumns(
  names: RuleNames,
): Record<'address' | 'rule', RowColumn<NamedAddress>> {
  return {
    address: {
      type: 'TEXT',
      valueOf: (row) => row.address,
      orderOf: (row) => addressOrder(row.address),
    },
    rule: {
      type: 'TEXT',
      valueOf: ({ ruleId }) =>
        ruleId === null ? EVERYONE : (names.get(ruleId) ?? `#${ruleId}`),
    },
  };
}

function figure<T>(valueOf: (row: T) => number): RowColumn<T> {
  return { type: 'INTEGER', valueOf };
}

/**
 * What orders addresses by their number: `192.0.2.9` before `192.0.2.10`,
 * and IPv4 before IPv6.
 * @param address - the address
 * @returns its kind, then its bytes
 */
function addressOrder(address: string): string {
  const parsed = parseAddress(address);
  if (parsed === undefined) return `9${address}`;
  let order = parsed.kind() === 'ipv4' ? '4' : '6';
  for (const byte of parsed.toByteArray()) {
    order += byte.toString(16).padStart(2, '0');
  }
  return order;
}
