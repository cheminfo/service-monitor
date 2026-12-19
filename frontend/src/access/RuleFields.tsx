import { HTMLSelect, InputGroup, TextArea } from '@blueprintjs/core';
import { HelpIcon } from 'react-cheminfo/ui';

import type { RateLimitScope } from '../types.ts';

import type { EditedRule, RuleDraft } from './ruleDraft.ts';
import { EXPIRIES } from './ruleDraft.ts';

/**
 * A rule's fields, held by the dialog around them.
 */
export interface RuleFieldsProps {
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
  /**
   * The rule changed, or what a new one starts from.
   */
  edited: EditedRule;
}

/**
 * Whose requests a rule names, how they are counted, and until when.
 * @param props - See {@link RuleFieldsProps}.
 * @returns The rows of the form.
 */
export function RuleFields(props: RuleFieldsProps) {
  const { draft, onChange, edited } = props;
  const isToken = draft.kind === 'token';
  const keptEnd = 'id' in edited ? edited.expiresAt : null;
  return (
    <>
      <label htmlFor="rule-label">Whose</label>
      <InputGroup
        size="small"
        id="rule-label"
        placeholder={
          isToken
            ? 'A customer, a script, a laboratory…'
            : 'A university, a crawler, a partner…'
        }
        value={draft.label}
        onValueChange={(label) => onChange({ ...draft, label })}
      />
      <label className="monitor-form__label" htmlFor="rule-addresses">
        {isToken ? 'Only from' : 'Addresses'}
        <HelpIcon
          content={{
            title: 'Addresses and host names',
            body: 'One a line: an address, a range such as 192.0.2.0/24, or a host name. A host name is looked up every five minutes, so the rule follows a machine whose address changes.',
          }}
        />
      </label>
      <TextArea
        size="small"
        id="rule-addresses"
        spellCheck={false}
        placeholder={isToken ? 'Any address' : '192.0.2.0/24\nlab.example.org'}
        value={draft.addresses}
        onChange={(event) =>
          onChange({ ...draft, addresses: event.currentTarget.value })
        }
      />
      <label htmlFor="rule-scope">Counted</label>
      <HTMLSelect
        minimal
        id="rule-scope"
        value={draft.limitScope}
        onChange={(event) =>
          onChange({
            ...draft,
            limitScope: event.currentTarget.value as RateLimitScope,
          })
        }
      >
        <option value="address">each address alone</option>
        <option value="rule">all together</option>
      </HTMLSelect>
      <label htmlFor="rule-expiry">Ends</label>
      <HTMLSelect
        minimal
        id="rule-expiry"
        value={draft.expiry}
        onChange={(event) =>
          onChange({ ...draft, expiry: event.currentTarget.value })
        }
      >
        {keptEnd !== null && (
          <option value="keep">
            {new Date(keptEnd).toLocaleString('en-GB')}
          </option>
        )}
        {EXPIRIES.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
      </HTMLSelect>
    </>
  );
}
