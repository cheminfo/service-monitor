import process from 'node:process';

import type { FastifyBaseLogger } from 'fastify';

import { createAccount, setAccountPassword } from './accounts.ts';
import { verifyPassword } from './password.ts';
import {
  REFUSAL_MESSAGES,
  passwordProblem,
  toUsername,
  usernameProblem,
} from './rules.ts';
import { toAccount } from './signIn.ts';
import type { AccountDirectory } from './store/AccountDirectory.ts';
import type { Account } from './types.ts';

/** The reader's username when `READER_USERNAME` is unset. */
export const DEFAULT_READER_USERNAME = 'reader';

/** Where the reader the `.env` defines is read from. */
export interface EnvReaderEnvironment {
  /**
   * The reader's username.
   * @default 'reader'
   */
  READER_USERNAME?: string;
  /**
   * The reader's password. Unset or empty, the `.env` defines no reader.
   * @default undefined
   */
  READER_PASSWORD?: string;
}

/**
 * Make the reader the `.env` defines exist, at every start: the account a
 * site's client signs in with.
 *
 * - `READER_USERNAME` is created with the role `read` and the password
 * `READER_PASSWORD`.
 * - A new `READER_PASSWORD` replaces the old one and ends its sessions. The
 * same one keeps them.
 * - An account of that name with a higher role is left alone, and the log says
 * so.
 * - Without `READER_PASSWORD` nothing is done: a reader created earlier stays
 * until an administrator removes it.
 * @param store - the accounts
 * @param log - where to say what was done
 * @param env - the environment to read
 * @returns the reader, or null when the `.env` defines none
 * @throws {Error} When `READER_USERNAME` or `READER_PASSWORD` cannot be used,
 * naming them.
 */
export async function syncEnvReader(
  store: AccountDirectory,
  log: FastifyBaseLogger,
  env: EnvReaderEnvironment = process.env,
): Promise<Account | null> {
  const password = env.READER_PASSWORD ?? '';
  if (password === '') return null;
  const username = toUsername(
    env.READER_USERNAME?.trim() || DEFAULT_READER_USERNAME,
  );
  const problem = usernameProblem(username) ?? passwordProblem(password);
  if (problem !== null) {
    throw new Error(
      `READER_USERNAME or READER_PASSWORD: ${REFUSAL_MESSAGES[problem]}`,
    );
  }

  const existing = store.byUsername(username);
  if (existing === undefined) {
    const created = await createAccount(store, {
      username,
      password,
      role: 'read',
    });
    log.info({ username }, 'created the reader the .env defines');
    return toAccount(created);
  }
  if (existing.role !== 'read') {
    log.warn(
      { username, role: existing.role },
      'READER_USERNAME names an account that does more than read: it is left as it is',
    );
    return null;
  }
  if (await verifyPassword(password, existing.passwordHash)) {
    return toAccount(existing);
  }
  const updated = await setAccountPassword(store, existing.id, password);
  if (updated === undefined) {
    throw new Error(`the reader ${username} was removed meanwhile`);
  }
  log.info({ username }, 'gave the reader the .env defines its new password');
  return toAccount(updated);
}
