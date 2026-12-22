import { InputGroup, Radio, RadioGroup } from '@blueprintjs/core';
import { HelpIcon } from 'react-cheminfo/ui';

import type { RateLimitScope } from '../types.ts';

import { AddressFields } from './AddressFields.tsx';
import { EXPIRIES } from './expiries.ts';
import type { EditedRule, RuleDraft } from './ruleDraft.ts';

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
  const keptEnd = 'id' in edited ? edited.expiresAt : null;
  return (
    <>
      <label htmlFor="rule-label">Whose</label>
      <InputGroup
        size="small"
        id="rule-label"
        placeholder="A university, a crawler, a partner…"
        value={draft.label}
        onValueChange={(label) => onChange({ ...draft, label })}
      />
      <label
        className="monitor-form__label monitor-form__label--top"
        htmlFor="rule-addresses"
      >
        Addresses
        <HelpIcon
          content={{
            title: 'Addresses, ranges and host names',
            body: (
              <>
                <p>
                  The filled bits are fixed, the pale ones are free: a range is
                  every address that shares the filled bits.
                </p>
                <p>Click or drag the bits to widen the range or narrow it.</p>
                <p>
                  A host name is looked up every five minutes, so the rule
                  follows a machine whose address changes.
                </p>
              </>
            ),
          }}
        />
      </label>
      <AddressFields
        id="rule-addresses"
        addresses={draft.addresses}
        onChange={(addresses) => onChange({ ...draft, addresses })}
      />
      <span id="rule-scope">Counted</span>
      <RadioGroup
        inline
        className="monitor-radios"
        aria-labelledby="rule-scope"
        selectedValue={draft.limitScope}
        onChange={(event) =>
          onChange({
            ...draft,
            limitScope: event.currentTarget.value as RateLimitScope,
          })
        }
      >
        <Radio value="address" label="Each address alone" />
        <Radio value="rule" label="All together" />
      </RadioGroup>
      <span id="rule-expiry">Ends</span>
      <ExpiryRadios
        labelledBy="rule-expiry"
        value={draft.expiry}
        kept={keptEnd}
        onChange={(expiry) => onChange({ ...draft, expiry })}
      />
    </>
  );
}

/**
 * When something ends, picked among `EXPIRIES`.
 * @param props - The pick, and what changes it.
 * @param props.labelledBy - The id of the label.
 * @param props.value - The id of the expiry, or `keep`.
 * @param props.kept - The end it has; null when it has none to keep.
 * @param props.onChange - Called with the id picked.
 * @returns The radio buttons, in a row.
 */
export function ExpiryRadios(props: {
  labelledBy: string;
  value: string;
  kept: number | null;
  onChange: (expiry: string) => void;
}) {
  const { labelledBy, value, kept, onChange } = props;
  return (
    <RadioGroup
      inline
      className="monitor-radios"
      aria-labelledby={labelledBy}
      selectedValue={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      {kept !== null && (
        <Radio
          value="keep"
          label={new Date(kept).toLocaleString('en-GB', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        />
      )}
      {EXPIRIES.map((one) => (
        <Radio key={one.value} value={one.value} label={one.label} />
      ))}
    </RadioGroup>
  );
}
