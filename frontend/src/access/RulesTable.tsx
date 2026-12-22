import { HTMLTable } from '@blueprintjs/core';
import { useDocumentListNavigation } from 'react-cheminfo/ui';

import { StickyHead } from '../StickyHead.tsx';
import { capitalize, spellInterval } from '../jobs/jobWords.ts';
import type { AccessHost, AccessRuleView, GuardedRoute } from '../types.ts';

import { RuleRows } from './RuleRows.tsx';
import { windowsOf } from './limitDraft.ts';
import { listedRules } from './listedRules.ts';
import { routeNames } from './routeNames.ts';
import type { EditedRule } from './ruleDraft.ts';
import type { TokenLine } from './ruleLines.ts';

/**
 * The rules, which one is charted, and what the reader may do with them.
 */
export interface RulesTableProps {
  /**
   * Every rule, the tokens included: those stand under their rule.
   */
  rules: readonly AccessRuleView[];
  hosts: readonly AccessHost[];
  /**
   * The routes the rules guard, and their parts.
   */
  routes: readonly GuardedRoute[];
  /**
   * What the parts are, such as `algorithm`; null when no route has any.
   */
  partName: string | null;
  /**
   * The rule or the token whose requests are charted.
   */
  selectedId: number | undefined;
  onSelect: (id: number | undefined) => void;
  /**
   * The current instant, in unix milliseconds, to mark the rules that ended.
   */
  now: number;
  /**
   * Open a rule to change it.
   * @default undefined — the rules are read, not changed
   */
  onEdit?: (edited: EditedRule) => void;
  /**
   * Start a token for a line of a rule.
   * @default undefined — the rules are read, not changed
   */
  onCreateToken?: (line: TokenLine) => void;
  /**
   * Read a token from the server, to copy it.
   * @default undefined — none can be copied
   */
  onReadToken?: (token: AccessRuleView) => Promise<string>;
  /**
   * Disable a rule or a token, or enable it again.
   * @default undefined — the rules are read, not changed
   */
  onDisable?: (rule: AccessRuleView, disabled: boolean) => void;
  /**
   * Remove a rule or a token.
   * @default undefined — the rules are read, not changed
   */
  onRemove?: (rule: AccessRuleView) => void;
}

/**
 * Every rule, Everyone first and the others by name, a row for each route and
 * each part it names, a column for each window: the most requests served in
 * it. A click on a rule's name charts its requests; ArrowUp and ArrowDown move
 * to the next one. The tokens stand under their rule's name. The head stays in
 * sight while the page scrolls.
 * @param props - See {@link RulesTableProps}.
 * @returns The table.
 */
export function RulesTable(props: RulesTableProps) {
  const { rules, hosts, routes, partName, selectedId, onSelect, now } = props;
  const { onEdit, onCreateToken, onReadToken, onDisable, onRemove } = props;
  const shown = listedRules(rules);
  const containerRef = useDocumentListNavigation<HTMLDivElement>({
    length: selectedId === undefined ? 0 : shown.length,
    selectedIndex: shown.findIndex((rule) => rule.id === selectedId),
    onSelect: (index) => onSelect(shown[index]?.id),
  });
  const windows = windowsOf(shown);
  const paths: string[] = [];
  for (const { route } of routes) paths.push(route);
  const nameOf = routeNames(paths);
  return (
    <div className="monitor-scroll" ref={containerRef}>
      <HTMLTable compact className="monitor-table monitor-rules">
        <StickyHead>
          <tr>
            <th>Who</th>
            <th>Route</th>
            {partName !== null && <th>{capitalize(partName)}</th>}
            {windows.map((windowMs) => (
              <th key={windowMs} className="monitor-table__count">
                {spellInterval(windowMs)}
              </th>
            ))}
            <th className="monitor-table__count">Requests</th>
            <th className="monitor-table__count">Refused</th>
            <th className="monitor-table__count">Clients</th>
            <th>Last</th>
            {onEdit !== undefined && <th className="monitor-rule__do" />}
          </tr>
        </StickyHead>
        {shown.map((rule) => (
          <RuleRows
            key={rule.id}
            rule={rule}
            rules={rules}
            hosts={hosts}
            windows={windows}
            nameOf={nameOf}
            guarded={routes}
            hasParts={partName !== null}
            now={now}
            isSelected={rule.id === selectedId}
            onToggle={() =>
              onSelect(rule.id === selectedId ? undefined : rule.id)
            }
            onSelect={onSelect}
            onEdit={onEdit}
            onCreateToken={onCreateToken}
            onReadToken={onReadToken}
            onDisable={onDisable}
            onRemove={onRemove}
          />
        ))}
      </HTMLTable>
    </div>
  );
}
