/**
 * What the access panel charts: one rule or one address at a time, so the
 * arrow keys move in one table.
 */
export type AccessSelection =
  { kind: 'rule'; id: number } | { kind: 'address'; address: string };
