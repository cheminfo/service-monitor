import {
  Button,
  Callout,
  Dialog,
  DialogBody,
  DialogFooter,
  InputGroup,
} from '@blueprintjs/core';
import { useState } from 'react';
import { HelpIcon } from 'react-cheminfo/ui';

import { messageOf } from '../requests/useLoaded.ts';
import type { AccessRuleInput, GuardedRoute } from '../types.ts';

import { RouteLimitsFields } from './RouteLimitsFields.tsx';
import { RuleFields } from './RuleFields.tsx';
import type { EditedRule } from './ruleDraft.ts';
import { draftOfRule, ruleOfDraft } from './ruleDraft.ts';

/**
 * What the dialog edits, and what it calls to keep it.
 */
export interface RuleDialogProps {
  edited: EditedRule;
  /**
   * The routes the rules guard, and their parts.
   */
  routes: readonly GuardedRoute[];
  /**
   * What the parts are, such as `algorithm`; null when no route has any.
   */
  partName: string | null;
  /**
   * Keep the rule: rejects with the server's sentence when it refuses.
   */
  onSave: (input: AccessRuleInput) => Promise<unknown>;
  onClose: () => void;
}

/**
 * A dialog to add a rule or change one: whose requests it names, and how many
 * it lets through on each route. It stays open and says why when the rule is
 * not kept.
 * @param props - See {@link RuleDialogProps}.
 * @returns The dialog, open.
 */
export function RuleDialog(props: RuleDialogProps) {
  const { edited, routes, partName, onSave, onClose } = props;
  const [draft, setDraft] = useState(() => draftOfRule(edited, routes));
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const save = () => {
    const rule = ruleOfDraft(draft, edited, Date.now());
    if (typeof rule === 'string') {
      setError(rule);
      return;
    }
    setError(undefined);
    setIsSaving(true);
    onSave(rule).then(onClose, (error_: unknown) => {
      setIsSaving(false);
      setError(messageOf(error_));
    });
  };
  return (
    <Dialog
      isOpen
      className="monitor-rule-dialog"
      title={titleOf(edited)}
      onClose={onClose}
    >
      <DialogBody>
        <div className="monitor-form">
          {draft.kind !== 'everyone' && (
            <RuleFields draft={draft} onChange={setDraft} edited={edited} />
          )}
          <label htmlFor="rule-note">Note</label>
          <InputGroup
            size="small"
            id="rule-note"
            value={draft.note}
            onValueChange={(note) => setDraft({ ...draft, note })}
          />
        </div>
        <h4 className="monitor-form__label">
          What it allows
          <HelpIcon
            content={{
              title: 'Limits',
              body: (
                <>
                  <p>
                    Every number of a line holds. A blank field is no limit.
                  </p>
                  <p>
                    Each route is counted alone: 5 in 5 min is 5 on every one.
                    {partName !== null &&
                      ` Each ${partName} counts with its route, unless its own line says otherwise.`}
                  </p>
                  <p>A window starts with the first request counted in it.</p>
                </>
              ),
            }}
          />
        </h4>
        <p className="monitor-form__words">
          Everything is refused until a line allows it. A line follows the one
          it is under, until it says something of its own.
        </p>
        <RouteLimitsFields
          draft={draft}
          partName={partName}
          onChange={setDraft}
        />
        {error !== undefined && (
          <Callout intent="danger" icon="error" title="The rule was not kept">
            {error}
          </Callout>
        )}
      </DialogBody>
      <DialogFooter
        actions={
          <>
            <Button text="Cancel" onClick={onClose} />
            <Button
              intent="primary"
              text="Save"
              loading={isSaving}
              onClick={save}
            />
          </>
        }
      />
    </Dialog>
  );
}

function titleOf(edited: EditedRule): string {
  return 'id' in edited ? `Change ${edited.label}` : 'Add a rule';
}
