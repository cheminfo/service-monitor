import type { AccessRule, AccessRuleInput } from '../types.ts';

import type { CheckedRule, CheckedToken } from './accessInput.ts';
import { checkRule } from './accessInput.ts';
import type { AccessStatements } from './accessStatements.ts';
import { ruleOf } from './accessStatements.ts';
import { parseRange } from './addressRange.ts';
import type { TokenSecret } from './tokenRules.ts';
import { lineProblem, readRules, tokenRuleOf } from './tokenRules.ts';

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
   * A token reads its addresses and its line from its rule.
   * @returns them
   */
  list(): AccessRule[] {
    const rules: AccessRule[] = [];
    for (const { rule } of readRules(this.#statements.rules.all())) {
      rules.push(rule);
    }
    return rules;
  }

  /**
   * The rules of the tokens, by their hash.
   * @returns them
   */
  byTokenHash(): Map<string, AccessRule> {
    const tokens = new Map<string, AccessRule>();
    for (const { rule, hash } of readRules(this.#statements.rules.all())) {
      if (hash !== null) tokens.set(hash, rule);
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
   * @returns it; a sentence when another rule names one of its addresses
   */
  add(
    checked: CheckedRule,
    changedBy: string | null,
    now: number,
  ): AccessRule | string {
    const taken = this.#takenBy(checked, undefined);
    if (taken !== undefined) return taken;
    const row = this.#statements.insertRule.getRequired(
      ...valuesOf(checked, changedBy, now),
    );
    this.#onChange();
    return ruleOf(row);
  }

  /**
   * Add a token for a line of a rule.
   * @param parentId - the rule's id
   * @param checked - the token, from `checkToken`
   * @param needsToken - whether a part of a route needs a token
   * @param context - who writes it, when, and its secret from `createToken`
   * @param context.changedBy - who writes it
   * @param context.now - the current instant, in unix milliseconds
   * @param context.secret - the token, its hash and its last characters
   * @returns it; a sentence when the line cannot have one; undefined when no rule for addresses or everyone has this id
   */
  addToken(
    parentId: number,
    checked: CheckedToken,
    needsToken: (route: string, part: string) => boolean,
    context: { changedBy: string | null; now: number; secret: TokenSecret },
  ): AccessRule | string | undefined {
    const { label, route, part, expiresAt } = checked;
    const parent = this.list().find((rule) => rule.id === parentId);
    if (parent === undefined || parent.kind === 'token') return undefined;
    const problem = lineProblem(parent, route, part, needsToken);
    if (problem !== undefined) return problem;
    const { changedBy, now, secret } = context;
    const row = this.#statements.insertToken.getRequired(
      label,
      parentId,
      route,
      part,
      expiresAt,
      now,
      changedBy,
      secret.hash,
      secret.hint,
      secret.token,
    );
    this.#onChange();
    return tokenRuleOf(row, parent);
  }

  /**
   * Skip a rule, or take it into account again. Everyone's is never skipped.
   * @param id - its id
   * @param disabled - whether it is skipped
   * @param changedBy - who writes it
   * @param now - the current instant, in unix milliseconds
   * @returns it; undefined when no rule but everyone's has this id
   */
  disable(
    id: number,
    disabled: boolean,
    changedBy: string | null,
    now: number,
  ): AccessRule | undefined {
    const row = this.#statements.disableRule.get(
      id,
      Number(disabled),
      now,
      changedBy,
    );
    this.#onChange();
    return row && this.list().find((rule) => rule.id === id);
  }

  /**
   * Change a rule. It keeps its kind; a token's cannot be changed.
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
