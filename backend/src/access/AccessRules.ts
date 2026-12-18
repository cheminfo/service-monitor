import type { DatabaseSync } from 'node:sqlite';

import type { AccessDecision, AccessRange, AccessSettings } from '../types.ts';

import type { CheckedRange } from './accessInput.ts';
import type { RangeRow, SettingsRow } from './accessStatements.ts';
import {
  prepareAccessStatements,
  rangeOf,
  settingsOf,
} from './accessStatements.ts';
import type { ParsedRange } from './addressRange.ts';
import {
  bySpecificity,
  mostSpecificRange,
  parseAddress,
  parseRange,
  rangeHolds,
} from './addressRange.ts';
import { decisionFor } from './decision.ts';

/**
 * The ranges, each parsed, the most specific first.
 */
interface RuleSet {
  readAt: number;
  ranges: Array<{ range: AccessRange; parsed: ParsedRange }>;
  parsedRanges: ParsedRange[];
  settings: AccessSettings;
}

/**
 * The ranges of addresses and their rules, and the rule for the addresses no
 * range names, in the monitor store. Read again every few seconds, so a
 * change another process makes applies here soon after.
 */
export class AccessRules {
  readonly #statements: ReturnType<typeof prepareAccessStatements>;
  readonly #refreshMs: number;
  #rules: RuleSet | undefined;

  /**
   * Read and write the rules through the store's connection.
   * @param database - the store's connection, its tables migrated
   * @param refreshMs - how long the rules are kept before read again
   */
  constructor(database: DatabaseSync, refreshMs = 5000) {
    this.#statements = prepareAccessStatements(database);
    this.#refreshMs = refreshMs;
  }

  /**
   * Every range, by its network address.
   * @returns them
   */
  list(): AccessRange[] {
    const rows = this.#statements.list.all();
    const ranges = new Array<AccessRange>(rows.length);
    for (let index = 0; index < rows.length; index++) {
      ranges[index] = rangeOf(rows[index] as RangeRow);
    }
    return ranges;
  }

  /**
   * A range.
   * @param id - its id
   * @returns it, or undefined when no range has this id
   */
  byId(id: number): AccessRange | undefined {
    const row = this.#statements.byId.get(id);
    return row === undefined ? undefined : rangeOf(row);
  }

  /**
   * Add a range, or replace the one with this id.
   * @param checked - the range, from `checkRange`
   * @param changedBy - who writes it
   * @param now - the current instant, in unix milliseconds
   * @param id - the range replaced; a new one when absent
   * @returns it; a sentence when another range has the same addresses; undefined when no range has this id
   */
  write(
    checked: CheckedRange,
    changedBy: string | null,
    now: number,
    id?: number,
  ): AccessRange | string | undefined {
    const { cidr } = checked.parsed;
    const other = this.#statements.idOfCidr.get(cidr);
    if (other !== undefined && other.id !== id) {
      return `${cidr} already has a rule: change that one.`;
    }
    const values = [
      cidr,
      checked.label,
      checked.policy,
      checked.limit?.requests ?? null,
      checked.limit?.windowMs ?? null,
      checked.limit?.scope ?? null,
      checked.note,
      checked.expiresAt,
      now,
      changedBy,
    ];
    const written =
      id === undefined
        ? this.#statements.insert.get(...values)
        : this.#statements.update.get(...values, id);
    this.#rules = undefined;
    return written === undefined ? undefined : rangeOf(written);
  }

  /**
   * Remove a range: its addresses then follow the settings.
   * @param id - its id
   * @returns whether a range had this id
   */
  remove(id: number): boolean {
    const { changes } = this.#statements.remove.run(id);
    this.#rules = undefined;
    return Number(changes) > 0;
  }

  /**
   * The rule for the addresses no range names.
   * @returns it
   */
  settings(): AccessSettings {
    return settingsOf(this.#statements.settings.get() as SettingsRow);
  }

  /**
   * Change the rule for the addresses no range names.
   * @param settings - the settings, from `checkSettings`
   * @param settings.mode - who is served when no range says
   * @param settings.defaultLimit - the limit of each such address
   * @param changedBy - who writes them
   * @param now - the current instant, in unix milliseconds
   * @returns them
   */
  writeSettings(
    settings: Pick<AccessSettings, 'mode' | 'defaultLimit'>,
    changedBy: string | null,
    now: number,
  ): AccessSettings {
    this.#statements.writeSettings.run(
      settings.mode,
      settings.defaultLimit?.requests ?? null,
      settings.defaultLimit?.windowMs ?? null,
      now,
      changedBy,
    );
    this.#rules = undefined;
    return this.settings();
  }

  /**
   * What the rules say of an address: the most specific range that has not
   * expired, else the settings.
   * @param address - the client's address
   * @param now - the current instant, in unix milliseconds
   * @returns the decision
   */
  decide(address: string, now: number): AccessDecision {
    const rules = this.#ruleSet(now);
    const parsed = parseAddress(address);
    let range: AccessRange | null = null;
    if (parsed !== undefined) {
      for (const candidate of rules.ranges) {
        const { expiresAt } = candidate.range;
        if (expiresAt !== null && expiresAt <= now) continue;
        if (rangeHolds(parsed, candidate.parsed)) {
          range = candidate.range;
          break;
        }
      }
    }
    return decisionFor(parsed?.toString() ?? address, range, rules.settings);
  }

  /**
   * Which range each address falls in most specifically, expired ranges
   * included: the one its requests are counted for.
   * @param now - the current instant, in unix milliseconds
   * @returns the range's id for an address, or null
   */
  attribution(now: number): (address: string) => number | null {
    const { ranges, parsedRanges } = this.#ruleSet(now);
    return (address) => {
      const parsed = parseAddress(address);
      if (parsed === undefined) return null;
      const index = mostSpecificRange(parsed, parsedRanges);
      return index === -1 ? null : (ranges[index]?.range.id ?? null);
    };
  }

  /**
   * The rules, read again once they are older than the refresh interval.
   * @param now - the current instant, in unix milliseconds
   * @returns them
   */
  #ruleSet(now: number): RuleSet {
    if (
      this.#rules !== undefined &&
      now - this.#rules.readAt < this.#refreshMs
    ) {
      return this.#rules;
    }
    const unsorted: RuleSet['ranges'] = [];
    for (const range of this.list()) {
      const parsed = parseRange(range.cidr);
      if (parsed !== undefined) unsorted.push({ range, parsed });
    }
    const ranges = unsorted.toSorted((a, b) =>
      bySpecificity(a.parsed, b.parsed),
    );
    const parsedRanges = new Array<ParsedRange>(ranges.length);
    for (let index = 0; index < ranges.length; index++) {
      parsedRanges[index] = (ranges[index] as RuleSet['ranges'][0]).parsed;
    }
    const settings = this.settings();
    this.#rules = { readAt: now, ranges, parsedRanges, settings };
    return this.#rules;
  }
}
