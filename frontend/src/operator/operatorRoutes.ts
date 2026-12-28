import type { RouteMeta } from 'react-cheminfo/core';

import type { WordReader } from './words.ts';
import { OPERATOR_WORDS } from './words.ts';

const ENGLISH: WordReader = { or: (_key, fallback) => fallback };

/**
 * The operator's two pages as a site's route table lists them: titled in the
 * tab and never indexed, the System page answering every section below it.
 * @param t - The chrome's formatter, in the language of the page. Left out, the
 *   pages read in English.
 * @returns One entry per page, to add to the site's own table where its server
 *   has an operator.
 */
export function operatorRoutes(t: WordReader = ENGLISH): readonly RouteMeta[] {
  return [
    {
      path: '/system',
      title: t.or('operator.system', OPERATOR_WORDS.system),
      description: t.or('operator.systemNote', OPERATOR_WORDS.systemNote),
      indexed: false,
      prefix: true,
    },
    {
      path: '/accounts',
      title: t.or('account.accounts', OPERATOR_WORDS.accounts),
      description: t.or('operator.accountsNote', OPERATOR_WORDS.accountsNote),
      indexed: false,
    },
  ];
}
