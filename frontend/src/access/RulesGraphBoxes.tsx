import { Button, Icon, Tag } from '@blueprintjs/core';
import { formatInteger } from 'react-cheminfo/core';

import type { AccessRuleView } from '../types.ts';

import { POLICY_TAGS } from './accessWords.ts';
import type { EditedRule } from './ruleDraft.ts';
import type {
  LineNode,
  OutcomeNode,
  RequestNode,
  RuleNode,
} from './rulesTree.ts';
import { isOff, limitsWords } from './rulesTree.ts';

/**
 * What the boxes of the graph need besides their node.
 */
export interface RulesGraphOptions {
  /**
   * Whether the routes have parts, such as algorithms.
   */
  hasParts: boolean;
  /**
   * The current instant, in unix milliseconds, to fade the rules that ended.
   */
  now: number;
  /**
   * The rule whose requests are charted.
   */
  selectedId: number | undefined;
  onSelect: (id: number | undefined) => void;
  /**
   * Opens a rule to change it.
   * @default undefined — the rules are read, not changed
   */
  onEdit?: (edited: EditedRule) => void;
}

/**
 * The root: a request, and how many came over the period.
 * @param props - The node.
 * @param props.node - The request node.
 * @returns The box.
 */
export function RequestBox(props: { node: RequestNode }) {
  const { requests } = props.node;
  return (
    <div className="monitor-graph__box monitor-graph__box--request">
      <strong>Request</strong>
      <span className="monitor-faint monitor-graph__text">
        {formatInteger(requests)} in the period
      </span>
    </div>
  );
}

/**
 * A rule: its name, which charts its requests, whom it names, what it was
 * asked and refused, its tokens, and the button that changes it.
 * @param props - The node and the graph's options.
 * @param props.node - The rule node.
 * @param props.options - See {@link RulesGraphOptions}.
 * @returns The box.
 */
export function RuleBox(props: { node: RuleNode; options: RulesGraphOptions }) {
  const { node, options } = props;
  const { rule, tokens } = node;
  const { selectedId, onSelect, onEdit, now } = options;
  const { id, label, counts } = rule;
  const isSelected = id === selectedId;
  const refused = counts.blocked + counts.limited;
  return (
    <div
      className={classesOf(
        'monitor-graph__box monitor-graph__box--rule',
        isSelected && 'monitor-graph__box--selected',
        isOff(rule, now) && 'monitor-graph__box--off',
      )}
      data-testid="monitor-graph-rule"
    >
      <div className="monitor-graph__text">
        <button
          type="button"
          className="monitor-link monitor-rule__name"
          aria-pressed={isSelected}
          title="Chart its requests"
          onClick={() => onSelect(isSelected ? undefined : id)}
        >
          {label}
        </button>{' '}
        <span className="monitor-faint">#{id}</span>
      </div>
      <div className="monitor-graph__text monitor-faint" title={whoTitle(rule)}>
        {whoWords(rule)}
      </div>
      <div className="monitor-graph__text">
        {formatInteger(counts.requests)} req
        {refused > 0 && (
          <span className="monitor-graph__refused">
            {' '}
            · {formatInteger(refused)} refused
          </span>
        )}
        {tokens > 0 && (
          <span className="monitor-faint">
            {' '}
            · <Icon icon="key" size={11} /> {tokens}
          </span>
        )}
      </div>
      {onEdit !== undefined && (
        <Button
          className="monitor-graph__edit"
          size="small"
          variant="minimal"
          icon={<Icon icon="edit" size={12} />}
          aria-label={`Change ${label}`}
          onClick={() => onEdit(rule)}
        />
      )}
    </div>
  );
}

/**
 * A line of a rule: the route, the part, and a key when it needs a token.
 * @param props - The node, and whether the routes have parts.
 * @param props.node - The line node.
 * @param props.hasParts - Whether the routes have parts.
 * @returns The words.
 */
export function LineText(props: { node: LineNode; hasParts: boolean }) {
  const { node, hasParts } = props;
  const { place, line } = node;
  return (
    <span className="monitor-graph__text">
      {place}
      {hasParts && (
        <span className="monitor-faint"> · {line.part ?? 'any'}</span>
      )}
      {line.needsToken && (
        <span className="monitor-rule__key" title="Needs a token">
          <Icon icon="key" size={12} />
        </span>
      )}
    </span>
  );
}

/**
 * What a line gives: Unlimited, its limits, or Refused.
 * @param props - The node.
 * @param props.node - The outcome node.
 * @returns The tag.
 */
export function OutcomeTag(props: { node: OutcomeNode }) {
  const { said } = props.node;
  const policy = said.policy ?? 'block';
  const { text, intent } = POLICY_TAGS[policy];
  return (
    <Tag minimal intent={intent} className="monitor-graph__text">
      {policy === 'limit' ? limitsWords(said.limits) : text}
    </Tag>
  );
}

function whoWords(rule: AccessRuleView): string {
  if (rule.kind === 'everyone') return 'Whoever no other rule names';
  const [first, ...rest] = rule.addresses;
  if (first === undefined) return 'No address';
  return rest.length === 0 ? first : `${first} and ${rest.length} more`;
}

function whoTitle(rule: AccessRuleView): string | undefined {
  return rule.addresses.length > 1 ? rule.addresses.join('\n') : undefined;
}

function classesOf(...classes: Array<string | false>): string {
  const kept: string[] = [];
  for (const one of classes) if (one) kept.push(one);
  return kept.join(' ');
}
