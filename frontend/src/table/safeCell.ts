/**
 * A text a client chose, safe in a spreadsheet, which would run one that
 * starts as a formula.
 * @param text - the text
 * @returns it, quoted when it starts as a formula
 */
export function safeCell(text: string): string {
  return /^[\t\r+=@-]/.test(text) ? `'${text}` : text;
}
