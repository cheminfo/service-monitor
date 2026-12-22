import type { DatabaseSync } from 'node:sqlite';

import type { AccessDecision, AccessSettings, GuardedRoute } from '../types.ts';

import { AccessHosts } from './AccessHosts.ts';
import { AccessUsage } from './AccessUsage.ts';
import { RuleRecords } from './RuleRecords.ts';
import type { AccessStatements } from './accessStatements.ts';
import {
  DEFAULT_REFUSAL_MESSAGE,
  guardedRouteOf,
  prepareAccessStatements,
} from './accessStatements.ts';
import { parseAddress } from './addressRange.ts';
import type { AccessQuestion } from './decision.ts';
import { decisionFor } from './decision.ts';
import { routeKey } from './guardedParts.ts';
import type { RefusalWords } from './refusalReply.ts';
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
   * Every route guarded, and the parts of them.
   * @returns them, by their path, each route before its parts
   */
  routes(): GuardedRoute[] {
    const routes: GuardedRoute[] = [];
    for (const row of this.#statements.routes.all()) {
      routes.push(guardedRouteOf(row));
    }
    return routes;
  }

  /**
   * Keep the routes a server guards, as it starts.
   * @param routes - the routes and their parts
   * @param partName - what the parts are, such as `algorithm`; what is kept when absent
   */
  declareRoutes(routes: Iterable<GuardedRoute>, partName?: string): void {
    for (const { route, part, needsToken } of routes) {
      this.#statements.declareRoute.run(route, part ?? '', needsToken ? 1 : 0);
    }
    if (partName !== undefined) this.#statements.declarePartName.run(partName);
    this.#forget();
  }

  /**
   * Forget routes a server no longer guards by themselves, such as those that
   * now depend on others. A rule that names one loses its line, which would
   * judge nothing.
   * @param routes - the routes, as declared
   */
  dropRoutes(routes: Iterable<string>): void {
    for (const route of routes) {
      this.#statements.dropRoute.run(route);
      this.#statements.dropLines.run(route);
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
      partName: row.partName || null,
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
   * The words a refusal is written with.
   * @param now - the current instant, in unix milliseconds
   * @returns the operator's text, else the service's, and what the parts are
   */
  refusalWords(now: number): RefusalWords {
    const { settings } = this.#ruleSet(now);
    const { refusalMessage, defaultRefusalMessage, partName } = settings;
    return {
      text: refusalMessage ?? defaultRefusalMessage,
      partName: partName ?? 'part',
    };
  }

  /**
   * What the rules say of a request: see `decisionFor`.
   * @param question - the address, the route, its part and the token
   * @param now - the current instant, in unix milliseconds
   * @returns the decision
   */
  decide(question: AccessQuestion, now: number): AccessDecision {
    return decisionFor(this.#ruleSet(now), question, now);
  }

  /**
   * The rule of a token, and why it is refused from an address.
   * @param tokenHash - the hash of the token, from `hashToken`
   * @param address - the address
   * @param now - the current instant, in unix milliseconds
   * @returns its rule, undefined for a token not known, and the reason, undefined when it is accepted
   */
  token(tokenHash: string, address: string, now: number) {
    const rules = this.#ruleSet(now);
    const rule = rules.tokens.get(tokenHash);
    const problem = rules.tokenProblem(rule, parseAddress(address), now);
    return { rule, problem };
  }

  /**
   * A token itself, to be copied again.
   * @param id - the id of its rule
   * @returns it; null for one created before tokens were kept; undefined when no token has this id
   */
  keptToken(id: number): string | null | undefined {
    return this.#statements.tokenById.get(id)?.token;
  }

  /**
   * The rules as they are now, whatever another process wrote since they were
   * last read.
   * @param now - the current instant, in unix milliseconds
   * @returns them, ready to judge a request
   */
  readAgain(now: number): RuleSet {
    this.#forget();
    return this.#ruleSet(now);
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
    const tokenParts = new Set<string>();
    for (const { route, part, needsToken } of this.routes()) {
      if (needsToken) tokenParts.add(routeKey(route, part));
    }
    const set = new RuleSet({
      tokenParts,
      rules: this.rules.list(),
      tokens: this.rules.byTokenHash(),
      hosts: this.hosts.list(),
      settings: this.settings(),
    });
    this.#known = { readAt: now, set };
    return set;
  }
}
