import type { CSSProperties } from 'react';
import { useMemo } from 'react';
import type { ArrowRendererOptions } from 'react-tree-svg';
import { TreeSvg } from 'react-tree-svg';

import type { AccessRuleView, GuardedRoute } from '../types.ts';

import type { RulesGraphOptions } from './RulesGraphBoxes.tsx';
import { renderRulesNode } from './renderRulesNode.tsx';
import { routeNames } from './routeNames.ts';
import type { EditedRule } from './ruleDraft.ts';
import type { RulesTreeNode } from './rulesTree.ts';
import { isOff, rulesTree } from './rulesTree.ts';

/**
 * The rules to draw, and what the reader may do with them.
 */
export interface RulesGraphProps {
  /**
   * Every rule, the tokens included: those are counted on their rule.
   */
  rules: readonly AccessRuleView[];
  /**
   * The routes the rules guard, and their parts.
   */
  routes: readonly GuardedRoute[];
  /**
   * Whether the routes have parts, such as algorithms.
   */
  hasParts: boolean;
  /**
   * The rule whose requests are charted.
   */
  selectedId: number | undefined;
  onSelect: (id: number | undefined) => void;
  /**
   * The current instant, in unix milliseconds, to fade the rules that ended.
   */
  now: number;
  /**
   * Opens a rule to change it.
   * @default undefined — the rules are read, not changed
   */
  onEdit?: (edited: EditedRule) => void;
}

const POSITIONS = { x: 1, y: 1, spacingVertical: 10, spacingHorizontal: 56 };

/**
 * Every rule at once, read from left to right: a request, the rule that names
 * it, the route and the part, and what that line gives. A rule's line is as
 * thick as its share of the requests; a disabled or ended rule is faded and
 * dashed. A click on a rule's name charts its requests.
 * @param props - See {@link RulesGraphProps}.
 * @returns The graph.
 */
export function RulesGraph(props: RulesGraphProps) {
  const { rules, routes, hasParts, selectedId, onSelect, now, onEdit } = props;
  const tree = useMemo(() => {
    const paths: string[] = [];
    for (const { route } of routes) paths.push(route);
    return [rulesTree(rules, routes, routeNames(paths))];
  }, [rules, routes]);
  const options = useMemo<RulesGraphOptions>(
    () => ({ hasParts, now, selectedId, onSelect, onEdit }),
    [hasParts, now, selectedId, onSelect, onEdit],
  );
  const arrows = useMemo(() => arrowsOf(rules, now), [rules, now]);
  return (
    <div className="monitor-scroll monitor-graph" data-testid="monitor-graph">
      <TreeSvg
        tree={tree}
        nodeRenderer={renderRulesNode}
        nodeRendererOptions={options}
        positionOptions={POSITIONS}
        getKey={keyOf}
        arrowRendererOptions={arrows}
        naturalSize
        svgProps={{ role: 'img', 'aria-label': 'The rules, as a tree' }}
      />
    </div>
  );
}

function keyOf(node: RulesTreeNode): string {
  return node.key;
}

/**
 * How the links are drawn: into a rule, as thick as its share of the
 * requests; out of a rule that is off, dashed.
 * @param rules - Every rule.
 * @param now - The current instant, in unix milliseconds.
 * @returns The options of the links.
 */
function arrowsOf(
  rules: readonly AccessRuleView[],
  now: number,
): ArrowRendererOptions<RulesTreeNode> {
  let most = 0;
  for (const { counts } of rules) {
    if (counts.requests > most) most = counts.requests;
  }
  return {
    arrowHead: false,
    className: 'monitor-graph__link',
    style: (child): CSSProperties | undefined => {
      if (child.kind === 'request') return undefined;
      const dashed = isOff(child.rule, now) ? '4 3' : undefined;
      if (child.kind !== 'rule' || most === 0) {
        return { strokeDasharray: dashed };
      }
      const share = Math.sqrt(child.rule.counts.requests / most);
      return { strokeWidth: 1.5 + 8 * share, strokeDasharray: dashed };
    },
  };
}
