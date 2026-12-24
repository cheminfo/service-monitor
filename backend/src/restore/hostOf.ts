/**
 * The host of an address.
 * @param address - the address a client sent
 * @returns it, `''` when it is not one, at most a hundred characters
 */
export function hostOf(address: string): string {
  return (URL.parse(address)?.host ?? '').slice(0, 100);
}
