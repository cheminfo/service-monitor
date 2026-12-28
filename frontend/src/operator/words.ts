/**
 * What the operator's pages say, in English: what the chrome of react-cheminfo
 * reads as until the installed version translates it, and what a site with no
 * language reads.
 */
export const OPERATOR_WORDS = {
  system: 'System',
  systemNote:
    'The health of the server, its logs, its requests and who may send them.',
  accounts: 'Accounts',
  accountsNote: 'The accounts that sign in here.',
} as const;

/**
 * What reads a word of the chrome: `useChromeT()`'s own formatter, or anything
 * with the same `or`.
 */
export interface WordReader {
  /**
   * The message of a key, or the fallback while the catalog has none.
   * @param key - The chrome's key.
   * @param fallback - What a catalog without the key reads as.
   * @returns The words, in the language of the page.
   */
  or: (key: string, fallback: string) => string;
}
