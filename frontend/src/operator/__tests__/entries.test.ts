import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { expect, test } from 'vitest';

import * as monitor from '../../index.ts';
import * as operator from '../index.ts';
import * as operatorPages from '../operatorPages.ts';

const STATIC_IMPORT =
  /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"](?<specifier>[^'"]+)['"]/gm;

interface Loaded {
  /** The specifiers that name a package, such as `react`. */
  packages: string[];
  /** The stylesheets a module imports. */
  stylesheets: string[];
}

/**
 * What importing a module loads, at once: its own static imports and theirs,
 * and nothing it only loads later on, with `import()`.
 * @param entry - The module's path.
 * @returns The packages and the stylesheets that are loaded.
 */
function loadedBy(entry: string): Loaded {
  const packages = new Set<string>();
  const stylesheets = new Set<string>();
  const seen = new Set<string>();
  const queue = [entry];

  for (const file of queue) {
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(STATIC_IMPORT)) {
      const specifier = match.groups?.specifier;
      if (specifier === undefined) continue;
      if (!specifier.startsWith('.')) {
        packages.add(specifier);
      } else if (specifier.endsWith('.css')) {
        stylesheets.add(join(dirname(file), specifier));
      } else {
        queue.push(join(dirname(file), specifier));
      }
    }
  }
  return { packages: [...packages].toSorted(), stylesheets: [...stylesheets] };
}

test('the names and the routes of the pages load nothing, so a route table, a Vite config and a test can import them', () => {
  const loaded = loadedBy(join(import.meta.dirname, '..', 'operatorPages.ts'));

  expect(loaded).toStrictEqual({ packages: [], stylesheets: [] });
});

test('the entry of the components loads no stylesheet: the System page brings its own when it opens', () => {
  const loaded = loadedBy(join(import.meta.dirname, '..', 'index.ts'));

  expect(loaded.stylesheets).toStrictEqual([]);
});

test('a site with a sign-in of its own draws the System page from the main entry, which needs no accounts', () => {
  const loaded = loadedBy(join(import.meta.dirname, '..', '..', 'index.ts'));

  expect(Object.keys(monitor)).toContain('OperatorMonitor');
  expect(loaded.packages).not.toContain('service-accounts-frontend');
});

test('the entry that Node can load names the pages and their routes', () => {
  expect(Object.keys(operatorPages).toSorted()).toStrictEqual([
    'OPERATOR_PAGE_IDS',
    'isOperatorPage',
    'operatorRoutes',
  ]);
});

test('the entry of the components holds the pages, the monitor, the menu, and what the other entry names', () => {
  expect(Object.keys(operator).toSorted()).toStrictEqual([
    'OPERATOR_PAGE_IDS',
    'OperatorAccountMenu',
    'OperatorAccountsPage',
    'OperatorMonitor',
    'OperatorPage',
    'OperatorSystemPage',
    'isOperatorPage',
    'operatorRoutes',
  ]);
});
