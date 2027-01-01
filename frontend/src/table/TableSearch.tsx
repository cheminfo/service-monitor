import { InputGroup } from '@blueprintjs/core';
import type { HelpContent } from 'react-cheminfo/ui';
import { HelpIcon } from 'react-cheminfo/ui';

/**
 * The search of a table.
 */
export interface TableSearchProps {
  /**
   * What a screen reader calls it: `Search the refused addresses`.
   */
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * What can be written in it.
   */
  help: HelpContent;
}

/**
 * The field a table is searched with, and the help on what it reads.
 * @param props - See {@link TableSearchProps}.
 * @returns The field.
 */
export function TableSearch(props: TableSearchProps) {
  const { label, placeholder, value, onChange, help } = props;
  return (
    <div className="monitor-table-search">
      <InputGroup
        size="small"
        type="search"
        leftIcon="search"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onValueChange={onChange}
      />
      <HelpIcon content={help} />
    </div>
  );
}
