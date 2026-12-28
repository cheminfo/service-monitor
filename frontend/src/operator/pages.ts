/** The pages of a site's operator, in the order its account menu lists them. */
export const OPERATOR_PAGE_IDS = ['system', 'accounts'] as const;

/** One of {@link OPERATOR_PAGE_IDS}. */
export type OperatorPageId = (typeof OPERATOR_PAGE_IDS)[number];

/**
 * Whether a name is one of the operator's pages.
 * @param name - What an address or a tab is named.
 * @returns True for `system` and `accounts`.
 */
export function isOperatorPage(
  name: string | null | undefined,
): name is OperatorPageId {
  for (const page of OPERATOR_PAGE_IDS) {
    if (page === name) return true;
  }
  return false;
}
