import type { AccessRule, AccessRuleInput } from '../types.ts';

import type { CheckedRule } from './accessInput.ts';
import { checkRule } from './accessInput.ts';
import type { AccessStatements } from './accessStatements.ts';
import { ruleOf } from './accessStatements.ts';
import { parseRange } from './addressRange.ts';

/**
 * A token as it is kept: its hash and its last characters.
 */
export interface TokenSecret {
  hash: string;
  hint: string;
}

/**
 * The rules, as they are written in the monitor store.
 */
export class RuleRecords {
  readonly #statements: AccessStatements;
  readonly #onChange: () => void;

  /**
   * Read and write the rules.
   * @param statements - the access rules' statements
   * @param onChange - called after each change
   */
  constructor(statements: AccessStatements, onChange: () => void) {
    this.#statements = statements;
    this.#onChange = onChange;
  }

  /**
   * Every rule: everyone's, then the addresses', then the tokens', by label.
   * @returns them
   */
  list(): AccessRule[] {
    const rules: AccessRule[] = [];
    for (const row of this.#statements.rules.all()) rules.push(ruleOf(row));
    return rules;
  }

  /**
   * The rules of the tokens, by their hash.
   * @returns them
   */
  byTokenHash(): Map<string, AccessRule> {
    const tokens = new Map<string, AccessRule>();
    for (const row of this.#statements.rules.all()) {
      if (row.hash !== null) tokens.set(row.hash, ruleOf(row));
    }
    return tokens;
  }

  /**
   * The host names the rules hold.
   * @returns them
   */
  hostNames(): Set<string> {
    const names = new Set<string>();
    for (const { addresses } of this.list()) {
      for (const address of addresses) {
        if (parseRange(address) === undefined) names.add(address);
      }
    }
    return names;
  }

  /**
   * Add a rule.
   * @param checked - the rule, from `checkRule`
   * @param changedBy - who writes it
   * @param now - the current instant, in unix milliseconds
   * @param secret - its token, from `createToken`; null for a rule without one
   * @returns it; a sentence when another rule names one of its addresses
   */
  add(
    checked: CheckedRule,
    changedBy: string | null,
    now: number,
    secret: TokenSecret | null = null,
  ): AccessRule | string {
    const taken = this.#takenBy(checked, undefined);
    if (taken !== undefined) return taken;
    const row = this.#statements.insertRule.getRequired(
      ...valuesOf(checked, changedBy, now),
      secret?.hash ?? null,
      secret?.hint ?? null,
    );
    this.#onChange();
    return ruleOf(row);
  }

  /**
   * Change a rule. It keeps its kind, and its token if it has one.
   * @param id - its id
   * @param checked - the rule, from `checkRule`
   * @param changedBy - who writes it
   * @param now - the current instant, in unix milliseconds
   * @returns it; a sentence when another rule names one of its addresses; undefined when no rule of its kind has this id
   */
  change(
    id: number,
    checked: CheckedRule,
    changedBy: string | null,
    now: number,
  ): AccessRule | string | undefined {
    const taken = this.#takenBy(checked, id);
    if (taken !== undefined) return taken;
    const row = this.#statements.updateRule.get(
      ...valuesOf(checked, changedBy, now),
      id,
    );
    this.#onChange();
    return row === undefined ? undefined : ruleOf(row);
  }

  /**
   * Remove a rule. Everyone's stays.
   * @param id - its id
   * @returns whether it was removed
   */
  remove(id: number): boolean {
    const { changes } = this.#statements.removeRule.run(id);
    this.#onChange();
    return Number(changes) > 0;
  }

  /**
   * Write the rules a service starts with, unless they were written before
   * or an operator already wrote one.
   * @param inputs - the rules; everyone's replaces the one there
   * @param now - the current instant, in unix milliseconds
   * @throws {Error} When a rule is wrong.
   */
  seed(inputs: readonly AccessRuleInput[], now: number): void {
    const rules: CheckedRule[] = [];
    for (const input of inputs) {
      const checked = checkRule(input);
      if (typeof checked === 'string') throw new Error(checked);
      if (checked.kind === 'token') throw new Error('a token is not seeded');
      rules.push(checked);
    }
    if (rules.length === 0) return;
    const { changes } = this.#statements.claimSeeding.run(now);
    if (Number(changes) === 0) return;
    const everyone = this.list().find((rule) => rule.kind === 'everyone');
    for (const checked of rules) {
      const written =
        checked.kind === 'everyone' && everyone !== undefined
          ? this.change(everyone.id, checked, null, now)
          : this.add(checked, null, now);
      if (typeof written === 'string') throw new Error(written);
    }
  }

  /**
   * Why a rule of addresses cannot be written: each address has one rule.
   * @param checked - the rule
   * @param id - the rule replaced, if any
   * @returns the sentence, or undefined when it can
   */
  #takenBy(checked: CheckedRule, id: number | undefined): string | undefined {
    if (checked.kind !== 'addresses') return undefined;
    for (const rule of this.list()) {
      if (rule.kind !== 'addresses' || rule.id === id) continue;
      for (const address of checked.addresses) {
        if (rule.addresses.includes(address)) {
          return `${address} is already in the rule "${rule.label}": change that one.`;
        }
      }
    }
    return undefined;
  }
}

function valuesOf(checked: CheckedRule, changedBy: string | null, now: number) {
  return [
    checked.kind,
    checked.label,
    JSON.stringify(checked.addresses),
    JSON.stringify(checked.routes),
    checked.limitScope,
    checked.note,
    checked.expiresAt,
    now,
    changedBy,
  ];
}
