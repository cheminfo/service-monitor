import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'vitest';

test('the contract and the ranges are the backend’s, byte for byte', () => {
  for (const file of [
    'types.ts',
    'jobTypes.ts',
    'requestTypes.ts',
    'refusalTypes.ts',
    'accessRuleTypes.ts',
    'accessTypes.ts',
    'accessStatusTypes.ts',
    'usageTypes.ts',
    'statisticsTypes.ts',
    'access/addressRange.ts',
  ]) {
    const here = readFileSync(join(import.meta.dirname, '..', file));
    const backend = readFileSync(
      join(import.meta.dirname, '../../../backend/src', file),
    );

    expect([file, here.equals(backend)]).toStrictEqual([file, true]);
  }
});
