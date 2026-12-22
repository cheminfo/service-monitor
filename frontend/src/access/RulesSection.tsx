import { Button } from '@blueprintjs/core';
import { useState } from 'react';
import { HelpIcon } from 'react-cheminfo/ui';

import type { MonitorClient } from '../apiClient.ts';
import type { PeriodBounds } from '../requests/period.ts';
import type { AccessResponse, AccessRuleView } from '../types.ts';

import { RemoveRule } from './RemoveRule.tsx';
import { RuleDialog } from './RuleDialog.tsx';
import { RuleRequests } from './RuleRequests.tsx';
import { RulesTable } from './RulesTable.tsx';
import { TokenDialog } from './TokenDialog.tsx';
import type { AccessSelection } from './accessSelection.ts';
import type { EditedRule } from './ruleDraft.ts';
import type { TokenLine } from './ruleLines.ts';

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
  const [creating, setCreating] = useState<TokenLine>();
  const [removing, setRemoving] = useState<AccessRuleView>();
  const selectedId = selection?.kind === 'rule' ? selection.id : undefined;
  const selected = rules.find((rule) => rule.id === selectedId);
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
                    A token opens one line that needs it, from the addresses of
                    its rule and within its limits.
                  </p>
                </>
              ),
            }}
          />
        </h3>
        {canManage && (
          <Button
            size="small"
            icon="add"
            text="Add addresses"
            onClick={() => onEdit({ kind: 'addresses', addresses: [] })}
          />
        )}
      </div>
      <RulesTable
        rules={rules}
        hosts={hosts}
        routes={routes}
        partName={settings.partName}
        selectedId={selectedId}
        onSelect={(id) =>
          onSelect(id === undefined ? undefined : { kind: 'rule', id })
        }
        now={bounds.to}
        onEdit={canManage ? onEdit : undefined}
        onCreateToken={canManage ? setCreating : undefined}
        onReadToken={
          canManage
            ? ({ id }) => client.readToken(id).then(({ token }) => token)
            : undefined
        }
        onDisable={
          canManage
            ? (rule, disabled) =>
                void client.disableRule(rule.id, disabled).then(onChange)
            : undefined
        }
        onRemove={canManage ? setRemoving : undefined}
      />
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
          ruleLabel={creating.rule.label}
          line={{ route: creating.route, part: creating.part }}
          name={creating.name}
          onClose={() => setCreating(undefined)}
          onCreate={async (input) => {
            const created = await client.addToken(creating.rule.id, input);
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
