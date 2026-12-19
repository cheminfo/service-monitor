import type { DatabaseSync } from 'node:sqlite';

import type { AccessDecision, AccessSettings } from '../types.ts';

import { AccessHosts } from './AccessHosts.ts';
import { AccessUsage } from './AccessUsage.ts';
import { RuleRecords } from './RuleRecords.ts';
import type { AccessStatements } from './accessStatements.ts';
import {
  DEFAULT_REFUSAL_MESSAGE,
  prepareAccessStatements,
} from './accessStatements.ts';
import { parseAddress } from './addressRange.ts';
import type { AccessQuestion } from './decision.ts';
import { decisionFor } from './decision.ts';
import { RuleSet } from './ruleSet.ts';

/**
 * Who may send requests and how many, in the monitor store. Read again every
 * few seconds, so a change another process makes applies here soon after.
 */
export class AccessRules {
  /** The rules themselves. */
  readonly rules: RuleRecords;

  /** The host names the rules hold, and their addresses. */
  readonly hosts: AccessHosts;

  /** What each caller used of its limits. */
  readonly usage: AccessUsage;

  readonly #statements: AccessStatements;
  readonly #refreshMs: number;
  #known: { readAt: number; set: RuleSet } | undefined;

  /**
   * Read and write the rules through the store's connection.
   * @param database - the store's connection, its tables migrated
   * @param refreshMs - how long the rules are kept before read again
   */
  constructor(database: DatabaseSync, refreshMs = 5000) {
    this.#statements = prepareAccessStatements(database);
    this.#refreshMs = refreshMs;
    const changed = () => this.#forget();
    this.rules = new RuleRecords(this.#statements, changed);
    this.usage = new AccessUsage(database);
    this.hosts = new AccessHosts(
      this.#statements,
      () => this.rules.hostNames(),
      changed,
    );
  }

  /**
   * Every route guarded.
   * @returns them, as declared, by their path
   */
  routes(): string[] {
    const routes: string[] = [];
    for (const { route } of this.#statements.routes.all()) routes.push(route);
    return routes;
  }

  /**
   * Keep the routes a server guards, as it starts.
   * @param routes - the routes, as declared
   * @param tokenRoutes - those that need a token
   */
  declareRoutes(
    routes: Iterable<string>,
    tokenRoutes: ReadonlySet<string> = new Set(),
  ): void {
    for (const route of routes) {
      this.#statements.declareRoute.run(route, tokenRoutes.has(route) ? 1 : 0);
    }
    this.#forget();
  }

  /**
   * What is said to a refused client.
   * @returns it
   */
  settings(): AccessSettings {
    const row = this.#statements.settings.getRequired();
    return {
      ...row,
      defaultRefusalMessage:
        row.defaultRefusalMessage || DEFAULT_REFUSAL_MESSAGE,
    };
  }

  /**
   * Change what is said to a refused client.
   * @param refusalMessage - the text; null for what the service says
   * @param changedBy - who writes it
   * @param now - the current instant, in unix milliseconds
   * @returns the settings
   */
  writeSettings(
    refusalMessage: string | null,
    changedBy: string | null,
    now: number,
  ): AccessSettings {
    this.#statements.writeSettings.run(refusalMessage, now, changedBy);
    this.#forget();
    return this.settings();
  }

  /**
   * Keep what a server tells a refused client when the operator wrote
   * nothing.
   * @param message - the text
   */
  declareRefusalMessage(message: string): void {
    this.#statements.declareRefusalMessage.run(message);
    this.#forget();
  }

  /**
   * What a refused client is told after the reason.
   * @param now - the current instant, in unix milliseconds
   * @returns the operator's text, else the service's
   */
  refusalMessage(now: number): string {
    const { settings } = this.#ruleSet(now);
    return settings.refusalMessage ?? settings.defaultRefusalMessage;
  }

  /**
   * What the rules say of a request: see `decisionFor`.
   * @param question - the address, the route and the token
   * @param now - the current instant, in unix milliseconds
   * @returns the decision
   */
  decide(question: AccessQuestion, now: number): AccessDecision {
    return decisionFor(this.#ruleSet(now), question, now);
  }

  /**
   * The rule naming an address the most specifically, on any route.
   * @param now - the current instant, in unix milliseconds
   * @returns the rule's id for an address; null when none but everyone's does
   */
  attribution(now: number): (address: string) => number | null {
    const rules = this.#ruleSet(now);
    return (address) => {
      const [first] = rules.namedBy(parseAddress(address), now);
      return first?.id ?? null;
    };
  }

  #forget(): void {
    this.#known = undefined;
  }

  /**
   * The rules, read again once they are older than the refresh interval.
   * @param now - the current instant, in unix milliseconds
   * @returns them
   */
  #ruleSet(now: number): RuleSet {
    const known = this.#known;
    if (known !== undefined && now - known.readAt < this.#refreshMs) {
      return known.set;
    }
    const tokenRoutes = new Set<string>();
    for (const { route, needsToken } of this.#statements.routes.all()) {
      if (needsToken === 1) tokenRoutes.add(route);
    }
    const set = new RuleSet({
      tokenRoutes,
      rules: this.rules.list(),
      tokens: this.rules.byTokenHash(),
      hosts: this.hosts.list(),
      settings: this.settings(),
    });
    this.#known = { readAt: now, set };
    return set;
  }
}
