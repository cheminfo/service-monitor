import { Button, InputGroup } from '@blueprintjs/core';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { useState } from 'react';

import { RangeBits } from './RangeBits.tsx';
import { parseHostName, parseRange } from './addressRange.ts';
import { withPrefix } from './rangeSpan.ts';

/**
 * The addresses of a rule, held by the form around them.
 */
export interface AddressFieldsProps {
  /**
   * The id of the first field, for its label.
   */
  id: string;
  /**
   * The addresses, the ranges and the host names, one a line.
   */
  addresses: string;
  onChange: (addresses: string) => void;
}

/**
 * The addresses of a rule, a field for each one, and beside it the range drawn
 * bit by bit. Enter adds a field, and a list pasted fills one for each entry.
 * @param props - See {@link AddressFieldsProps}.
 * @returns The fields, and a button to add one.
 */
export function AddressFields(props: AddressFieldsProps) {
  const { id, addresses, onChange } = props;
  const [added, setAdded] = useState<number>();
  const rows = addresses.split('\n');
  const replace = (index: number, entries: readonly string[]) =>
    onChange(rows.toSpliced(index, 1, ...entries).join('\n'));
  const add = () => {
    if (rows.at(-1) === '') return;
    setAdded(rows.length);
    onChange([...rows, ''].join('\n'));
  };
  return (
    <div className="monitor-addresses">
      {rows.map((text, index) => (
        <AddressField
          key={nameOf(index)}
          id={index === 0 ? id : undefined}
          name={nameOf(index)}
          text={text}
          autoFocus={index === added}
          onChange={(entries) => replace(index, entries)}
          onAdd={add}
          onRemove={rows.length > 1 ? () => replace(index, []) : undefined}
        />
      ))}
      <Button
        size="small"
        variant="minimal"
        icon="plus"
        className="monitor-addresses__add"
        text="Add an address"
        disabled={rows.at(-1) === ''}
        onClick={add}
      />
    </div>
  );
}

/**
 * One address, one range or one host name, and what it stands for.
 * @param props - The field, and what it calls.
 * @param props.id - The id of the field.
 * @param props.name - Its accessible name.
 * @param props.text - What is typed.
 * @param props.autoFocus - Whether it takes the keyboard when it appears.
 * @param props.onChange - Called with what stands in its place: several entries for a list pasted.
 * @param props.onAdd - Called to add a field.
 * @param props.onRemove - Called to remove this one; undefined for the only one.
 * @returns The row.
 */
function AddressField(props: {
  id: string | undefined;
  name: string;
  text: string;
  autoFocus: boolean;
  onChange: (entries: readonly string[]) => void;
  onAdd: () => void;
  onRemove: (() => void) | undefined;
}) {
  const { id, name, text, autoFocus, onChange, onAdd, onRemove } = props;
  const paste = (event: ClipboardEvent) => {
    // A field of one line drops the line ends, which glues a list together.
    const pasted = entriesOf(event.clipboardData.getData('text'));
    if (pasted.length < 2) return;
    event.preventDefault();
    onChange([...entriesOf(text), ...pasted]);
  };
  const enter = (event: KeyboardEvent) => {
    if (event.key === 'Enter') onAdd();
  };
  return (
    <div className="monitor-address">
      <InputGroup
        size="small"
        id={id}
        className="monitor-address__text"
        aria-label={name}
        autoFocus={autoFocus}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        placeholder="192.0.2.0/24 or lab.example.org"
        value={text}
        onValueChange={(typed) => onChange([typed])}
        onPaste={paste}
        onKeyDown={enter}
      />
      <div className="monitor-address__meaning">
        <AddressMeaning
          name={name}
          text={text}
          onChange={(changed) => onChange([changed])}
        />
      </div>
      {onRemove !== undefined && (
        <Button
          size="small"
          variant="minimal"
          icon="cross"
          aria-label={`Remove ${text || name}`}
          onClick={onRemove}
        />
      )}
    </div>
  );
}

/**
 * What a text stands for: a range drawn bit by bit, or a sentence.
 * @param props - The text, and what changes it.
 * @param props.name - The accessible name of its field.
 * @param props.text - What is typed.
 * @param props.onChange - Called with the text once the range is changed.
 * @returns The drawing or the sentence; nothing for a blank field.
 */
function AddressMeaning(props: {
  name: string;
  text: string;
  onChange: (text: string) => void;
}) {
  const { name, text, onChange } = props;
  const range = parseRange(text);
  if (range !== undefined) {
    return (
      <RangeBits
        range={range}
        label={`Fixed bits of ${name}`}
        onChange={(bits) => onChange(withPrefix(text, bits))}
      />
    );
  }
  if (text.trim() === '') return null;
  return (
    <span className="monitor-address__words">
      {parseHostName(text) === undefined
        ? 'Not an address, a range or a host name yet.'
        : 'A host name, looked up every five minutes.'}
    </span>
  );
}

function nameOf(index: number): string {
  return index === 0 ? 'Address' : `Address ${index + 1}`;
}

function entriesOf(text: string): string[] {
  return text.split(/[\s,;]+/).filter(Boolean);
}
