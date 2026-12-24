import {
  formatBytes,
  formatDuration,
  formatInteger,
} from 'react-cheminfo/core';

import type { UsageCounts } from '../types.ts';

/**
 * A figure of the usage, as a column shows it.
 */
export interface CountColumn {
  title: string;
  valueOf: (counts: UsageCounts) => number;
  format: (value: number) => string;
}

/**
 * The figures every table of the usage shows, in the order of their columns.
 */
export const COUNT_COLUMNS: readonly CountColumn[] = [
  {
    title: 'Requests',
    valueOf: (counts) => counts.requests,
    format: formatInteger,
  },
  {
    title: 'Refused',
    valueOf: (counts) => counts.refused,
    format: formatInteger,
  },
  {
    title: '4xx',
    valueOf: (counts) => counts.clientErrors,
    format: formatInteger,
  },
  {
    title: '5xx',
    valueOf: (counts) => counts.serverErrors,
    format: formatInteger,
  },
  { title: 'Sent', valueOf: (counts) => counts.bytes, format: formatBytes },
  {
    title: 'Mean time',
    valueOf: ({ timed, durationMs }) => (timed === 0 ? 0 : durationMs / timed),
    // The access log does not tell the time: a month read from it has none.
    format: (value) =>
      value === 0 ? '–' : formatDuration(value, { subSecond: true }),
  },
];
