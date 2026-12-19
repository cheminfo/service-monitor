import { lookup } from 'node:dns/promises';

import type { AccessHost } from '../types.ts';

import type { AccessStatements } from './accessStatements.ts';
import { hostOf } from './accessStatements.ts';

/**
 * Finds the addresses of a host name; rejects when it has none.
 */
export type HostLookup = (host: string) => Promise<string[]>;

/**
 * The host names the rules hold, and the addresses they stand for, in the
 * monitor store: a rule follows a machine whose address changes, and still
 * holds after a restart without a name server.
 */
export class AccessHosts {
  readonly #statements: AccessStatements;
  readonly #namesOf: () => Set<string>;
  readonly #onChange: () => void;

  /**
   * Read and write the host names.
   * @param statements - the access rules' statements
   * @param namesOf - reads the host names the rules hold
   * @param onChange - called after each change
   */
  constructor(
    statements: AccessStatements,
    namesOf: () => Set<string>,
    onChange: () => void,
  ) {
    this.#statements = statements;
    this.#namesOf = namesOf;
    this.#onChange = onChange;
  }

  /**
   * Every host name looked up, with its addresses.
   * @returns them, by name
   */
  list(): AccessHost[] {
    const hosts: AccessHost[] = [];
    for (const row of this.#statements.hosts.all()) hosts.push(hostOf(row));
    return hosts;
  }

  /**
   * Look up every host name the rules hold, and forget the others. A name
   * that is not found keeps the addresses it had, and says why.
   * @param lookupHost - finds the addresses of a name
   */
  async refresh(lookupHost: HostLookup = systemLookup): Promise<void> {
    const names = [...this.#namesOf()];
    const lookups = new Array<Promise<string[]>>(names.length);
    for (const [index, name] of names.entries()) {
      lookups[index] = lookupHost(name);
    }
    const found = await Promise.allSettled(lookups);
    const now = Date.now();
    for (const [index, name] of names.entries()) {
      const result = found[index];
      if (result?.status === 'fulfilled') {
        const addresses = JSON.stringify(result.value.toSorted());
        this.#statements.writeHost.run(name, addresses, now, null);
      } else {
        this.#statements.writeHost.run(
          name,
          null,
          now,
          reasonOf(result?.reason),
        );
      }
    }
    // Read again: a rule may have been written during the lookups.
    this.#statements.keepHosts.run(JSON.stringify([...this.#namesOf()]));
    this.#onChange();
  }
}

async function systemLookup(host: string): Promise<string[]> {
  const addresses: string[] = [];
  for (const { address } of await lookup(host, { all: true })) {
    addresses.push(address);
  }
  return addresses;
}

function reasonOf(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ENOTFOUND') return 'no address has this name';
  if (code === 'EAI_AGAIN') return 'the name server did not answer';
  return error instanceof Error ? error.message : String(error);
}
