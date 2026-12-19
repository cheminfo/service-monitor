import { Button } from '@blueprintjs/core';
import { useState } from 'react';
import { HelpIcon } from 'react-cheminfo/ui';

import type { MonitorClient } from '../apiClient.ts';
import type { PeriodBounds } from '../requests/period.ts';
import type {
  AccessResponse,
  AccessRuleView,
  CreatedAccessRule,
} from '../types.ts';

import { CreatedToken } from './CreatedToken.tsx';
import { RemoveRule } from './RemoveRule.tsx';
import { RuleDialog } from './RuleDialog.tsx';
import { RuleRequests } from './RuleRequests.tsx';
import { RulesTable } from './RulesTable.tsx';
import type { AccessSelection } from './accessSelection.ts';
import type { EditedRule } from './ruleDraft.ts';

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
   * Called once a rule is added, changed or removed.
   */
  onChange: () => void;
}

/**
 * The rules: how many requests each lets through on each route, the requests
 * of the one picked, and the dialogs that add, change and remove one.
 * @param props - See {@link RulesSectionProps}.
 * @returns The section.
 */
export function RulesSection(props: RulesSectionProps) {
  const { client, access, bounds, canManage, selection, onSelect } = props;
  const { edited, onEdit, onChange } = props;
  const { rules, routes, hosts } = access;
  const [created, setCreated] = useState<CreatedAccessRule>();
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
                    The rule of the token, then the rule naming the address,
                    then Everyone.
                  </p>
                  <p>The first one that covers the route decides alone.</p>
                </>
              ),
            }}
          />
        </h3>
        {canManage && (
          <>
            <Button
              size="small"
              icon="add"
              text="Add addresses"
              onClick={() => onEdit({ kind: 'addresses', addresses: [] })}
            />
            <Button
              size="small"
              icon="key"
              text="Create a token"
              onClick={() => onEdit({ kind: 'token', addresses: [] })}
            />
          </>
        )}
      </div>
      {created?.token !== undefined && (
        <CreatedToken
          label={created.label}
          token={created.token}
          onClose={() => setCreated(undefined)}
        />
      )}
      <RulesTable
        rules={rules}
        hosts={hosts}
        routes={routes}
        selectedId={selectedId}
        onSelect={(id) =>
          onSelect(id === undefined ? undefined : { kind: 'rule', id })
        }
        now={bounds.to}
        onEdit={canManage ? onEdit : undefined}
        onRemove={canManage ? setRemoving : undefined}
      />
      {selected !== undefined && (
        <RuleRequests
          client={client}
          name={selected.label}
          ruleId={selected.id}
          bounds={bounds}
        />
      )}
      {edited !== undefined && (
        <RuleDialog
          edited={edited}
          routes={routes}
          onClose={() => onEdit(undefined)}
          onSave={async (input) => {
            if ('id' in edited) await client.changeRule(edited.id, input);
            else setCreated(await client.addRule(input));
            onChange();
          }}
        />
      )}
      {removing !== undefined && (
        <RemoveRule
          onClose={() => setRemoving(undefined)}
          onRemove={() => client.removeRule(removing.id).then(onChange)}
        >
          Remove the rule of {removing.label}?{' '}
          {removing.kind === 'token'
            ? 'A request carrying its token is then refused.'
            : 'Its addresses then follow the next rule naming them, or Everyone.'}{' '}
          Its past requests stay counted.
        </RemoveRule>
      )}
    </>
  );
}
