import type { ReactNode } from 'react';
import type { NodeRenderer, RenderedNode } from 'react-tree-svg';

import type { RulesGraphOptions } from './RulesGraphBoxes.tsx';
import {
  LineText,
  OutcomeTag,
  RequestBox,
  RuleBox,
} from './RulesGraphBoxes.tsx';
import type { RulesTreeNode } from './rulesTree.ts';
import { isOff } from './rulesTree.ts';

const SIZES: Readonly<
  Record<RulesTreeNode['kind'], { width: number; height: number }>
> = {
  request: { width: 120, height: 44 },
  rule: { width: 230, height: 64 },
  line: { width: 160, height: 30 },
  outcome: { width: 200, height: 30 },
};

/**
 * Draws a node of the rules' tree as an HTML box, so it carries the same tags
 * and links as the table.
 * @param node - The node.
 * @param options - See {@link RulesGraphOptions}.
 * @returns The box and its size.
 */
export const renderRulesNode: NodeRenderer<RulesTreeNode, RulesGraphOptions> = (
  node,
  options,
): RenderedNode => {
  const { width, height } = SIZES[node.kind];
  return {
    width,
    height,
    element: (
      <foreignObject width={width} height={height}>
        {boxOf(node, options)}
      </foreignObject>
    ),
  };
};

function boxOf(node: RulesTreeNode, options: RulesGraphOptions): ReactNode {
  if (node.kind === 'request') return <RequestBox node={node} />;
  if (node.kind === 'rule') return <RuleBox node={node} options={options} />;
  const className = classesOf(
    'monitor-graph__box',
    isOff(node.rule, options.now) && 'monitor-graph__box--off',
  );
  if (node.kind === 'line') {
    return (
      <div className={className}>
        <LineText node={node} hasParts={options.hasParts} />
      </div>
    );
  }
  return (
    <div className={className}>
      <OutcomeTag node={node} />
    </div>
  );
}

function classesOf(...classes: Array<string | false>): string {
  const kept: string[] = [];
  for (const one of classes) if (one) kept.push(one);
  return kept.join(' ');
}
