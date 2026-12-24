import { Button, SegmentedControl } from '@blueprintjs/core';
import type { IconName } from '@blueprintjs/icons';
import { useState } from 'react';
import { HelpIcon } from 'react-cheminfo/ui';

import type { MonitorClient } from '../apiClient.ts';
import type { PeriodBounds } from '../requests/period.ts';
import type { AccessResponse, AccessRule, AccessRuleView } from '../types.ts';

import { RemoveRule } from './RemoveRule.tsx';
import { RuleDialog } from './RuleDialog.tsx';
import { RuleRequests } from './RuleRequests.tsx';
import { RulesGraph } from './RulesGraph.tsx';
import { RulesTable } from './RulesTable.tsx';
import { TokenDialog } from './TokenDialog.tsx';
import type { AccessSelection } from './accessSelection.ts';
import type { EditedRule } from './ruleDraft.ts';
import { tokensOf } from './ruleLines.ts';

type TokenOwner = Pick<AccessRule, 'id' | 'kind' | 'label'>;

type RulesView = 'table' | 'graph';

const VIEWS: Array<{ value: RulesView; label: string; icon: IconName }> = [
  { value: 'table', label: 'Table', icon: 'th-list' },
  { value: 'graph', label: 'Graph', icon: 'diagram-tree' },
];

/**
 * The rules, and what their section shares with the rest of the panel.
 */
export interface RulesSectionProps {
  client: MonitorClient;
  access: AccessResponse;
  bounds: PeriodBounds;
  canManage: boolean;
  selection: AccessSelection | undefined;
  onSelect: (selection: AccessSelection | undefined) => void;
  /**
   * The rule the dialog holds: a table elsewhere on the page starts one too.
   */
  edited: EditedRule | undefined;
  onEdit: (edited: EditedRule | undefined) => void;
  /**
   * Called once a rule or a token is added, changed or removed.
   */
  onChange: () => void;
}

/**
 * The rules and their tokens: how many requests each lets through on each
 * route, the requests of the one picked, and the dialogs that add, change and
 * remove one.
 * @param props - See {@link RulesSectionProps}.
 * @returns The section.
 */
export function RulesSection(props: RulesSectionProps) {
  const { client, access, bounds, canManage, selection, onSelect } = props;
  const { edited, onEdit, onChange } = props;
  const { rules, routes, hosts, settings } = access;
  const [creating, setCreating] = useState<TokenOwner>();
  const [removing, setRemoving] = useState<AccessRuleView>();
  const [view, setView] = useState<RulesView>('table');
  const selectedId = selection?.kind === 'rule' ? selection.id : undefined;
  const readToken = canManage
    ? ({ id }: AccessRuleView) =>
        client.readToken(id).then(({ token }) => token)
    : undefined;
  const disable = canManage
    ? (rule: AccessRuleView, disabled: boolean) =>
        void client.disableRule(rule.id, disabled).then(onChange)
    : undefined;
  const selected = rules.find((rule) => rule.id === selectedId);
  const select = (id: number | undefined) =>
    onSelect(id === undefined ? undefined : { kind: 'rule', id });
  return (
    <>
      <div className="monitor-panel__head monitor-panel__head--section">
        <h3 className="monitor-form__label">
          Rules
          <HelpIcon
            content={{
              title: 'Which rule decides',
              body: (
                <>
                  <p>
                    One rule decides alone, and refuses what it does not allow.
                  </p>
                  <p>
                    A valid token comes first, then the addresses, the smallest
                    range first, then Everyone. A disabled rule is skipped. The
                    table lists Everyone first, then the rules by name.
                  </p>
                  <p>
                    A token belongs to a rule: its holder is served as the rule
                    says, from its addresses, on the lines that need a token
                    too.
                  </p>
                </>
              ),
            }}
          />
        </h3>
        <SegmentedControl
          size="small"
          aria-label="Show the rules as"
          options={VIEWS}
          value={view}
          onValueChange={(value) => setView(value as RulesView)}
        />
        {canManage && (
          <Button
            size="small"
            icon="add"
            text="Add addresses"
            onClick={() => onEdit({ kind: 'addresses', addresses: [] })}
          />
        )}
      </div>
      {view === 'graph' ? (
        <RulesGraph
          rules={rules}
          routes={routes}
          hasParts={settings.partName !== null}
          selectedId={selectedId}
          onSelect={select}
          now={bounds.to}
          onEdit={canManage ? onEdit : undefined}
        />
      ) : (
        <RulesTable
          rules={rules}
          hosts={hosts}
          routes={routes}
          partName={settings.partName}
          selectedId={selectedId}
          onSelect={select}
          now={bounds.to}
          onEdit={canManage ? onEdit : undefined}
          onCreateToken={canManage ? setCreating : undefined}
          onReadToken={readToken}
          onDisable={disable}
          onRemove={canManage ? setRemoving : undefined}
        />
      )}
      {selected !== undefined && (
        <RuleRequests
          client={client}
          name={
            selected.kind === 'token'
              ? `The token ${selected.label}`
              : selected.label
          }
          ruleId={selected.id}
          bounds={bounds}
        />
      )}
      {edited !== undefined && (
        <RuleDialog
          edited={edited}
          routes={routes}
          partName={settings.partName}
          tokens={
            canManage
              ? {
                  ruleLabel: 'id' in edited ? edited.label : '',
                  tokens: 'id' in edited ? tokensOf(edited, rules) : [],
                  now: bounds.to,
                  onCreate:
                    'id' in edited ? () => setCreating(edited) : undefined,
                  onRead: readToken,
                  onDisable: disable,
                  onRemove: setRemoving,
                }
              : undefined
          }
          onClose={() => onEdit(undefined)}
          onSave={async (input) => {
            if ('id' in edited) await client.changeRule(edited.id, input);
            else await client.addRule(input);
            onChange();
          }}
        />
      )}
      {creating !== undefined && (
        <TokenDialog
          ruleLabel={creating.label}
          isEveryone={creating.kind === 'everyone'}
          onClose={() => setCreating(undefined)}
          onCreate={async (input) => {
            const created = await client.addToken(creating.id, input);
            onChange();
            return created;
          }}
        />
      )}
      {removing !== undefined && (
        <RemoveRule
          onClose={() => setRemoving(undefined)}
          onRemove={() => client.removeRule(removing.id).then(onChange)}
        >
          {removing.kind === 'token'
            ? `Remove the token of ${removing.label}? A request carrying it is then refused.`
            : `Remove the rule of ${removing.label}? Its addresses then follow the next rule that names them, or Everyone, and its tokens go with it.`}{' '}
          Its past requests stay counted.
        </RemoveRule>
      )}
    </>
  );
}
