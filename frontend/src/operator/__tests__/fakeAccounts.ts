import type { AccountRole } from 'service-accounts-frontend';
import {
  createAccountSession,
  createAccountsClient,
} from 'service-accounts-frontend';

/** Where the fake server answers. */
export const API = '/v1/admin';

/** The password every account of the fake server signs in with. */
export const PASSWORD = 'the right password';

/** The accounts of the fake server, by what each may do. */
const USERNAMES = { read: 'max', write: 'ada', admin: 'luc' } as const;

/**
 * The routes of the accounts, kept in memory: `max` reads, `ada` writes and
 * `luc` administers, all with the same password.
 * @param signedIn - What the account this browser is signed in as may do, when
 *   one is.
 * @returns The site's session over it, and the paths it was asked.
 */
export function fakeAccounts(signedIn?: AccountRole) {
  let username: string | null =
    signedIn === undefined ? null : USERNAMES[signedIn];
  const asked: string[] = [];

  function roleOf(name: string | null): AccountRole | null {
    for (const role of Object.keys(USERNAMES) as AccountRole[]) {
      if (USERNAMES[role] === name) return role;
    }
    return null;
  }

  function session() {
    return { signedIn: username !== null, username, role: roleOf(username) };
  }

  const fetcher: typeof fetch = (input, init) => {
    const path = pathOf(input);
    const method = init?.method ?? 'GET';
    asked.push(`${method} ${path}`);
    if (path === '/session') return Promise.resolve(Response.json(session()));
    if (path === '/login') {
      const body = JSON.parse(textOf(init?.body)) as {
        username: string;
        password: string;
      };
      if (body.password !== PASSWORD || roleOf(body.username) === null) {
        return Promise.resolve(
          Response.json(
            {
              statusCode: 401,
              error: 'Refused',
              message: 'Wrong username or password.',
              code: 'wrongCredentials',
            },
            { status: 401 },
          ),
        );
      }
      username = body.username;
      return Promise.resolve(Response.json(session()));
    }
    if (path === '/logout') {
      username = null;
      return Promise.resolve(Response.json(session()));
    }
    if (path === '/users') {
      return Promise.resolve(
        Response.json({
          users: [
            {
              id: 1,
              username: 'luc',
              role: 'admin',
              envManaged: false,
              createdAt: 1_790_000_000,
              passwordChangedAt: 1_790_000_000,
              lastSignInAt: null,
            },
          ],
        }),
      );
    }
    return Promise.resolve(
      Response.json({ message: 'not found' }, { status: 404 }),
    );
  };

  const store = createAccountSession(createAccountsClient(API, fetcher));
  return { store, asked };
}

/**
 * The route of the fake server a request asks for.
 * @param input - What `fetch` was given.
 * @returns The path after the server's root.
 */
function pathOf(input: Parameters<typeof fetch>[0]): string {
  let url: string;
  if (typeof input === 'string') url = input;
  else if (input instanceof URL) url = input.href;
  else url = input.url;
  return url.replace(API, '');
}

/**
 * The text of a request's body, which the accounts client always sends as JSON.
 * @param body - What the request carries.
 * @returns The JSON text.
 */
function textOf(body: RequestInit['body']): string {
  if (typeof body !== 'string') {
    throw new TypeError('the fake server reads JSON text only');
  }
  return body;
}
