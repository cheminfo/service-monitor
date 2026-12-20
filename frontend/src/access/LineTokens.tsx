import { Button, Icon } from '@blueprintjs/core';

import type { AccessRuleView } from '../types.ts';

/**
 * The tokens of a rule or of one of its lines, and what a click does.
 */
export interface LineTokensProps {
  tokens: readonly AccessRuleView[];
  /**
   * What they are for: `carbon nn, from Lab`, or `Lab` for the whole rule.
   */
  name: string;
  /**
   * Chart the requests of a token.
   */
  onSelect: (id: number) => void;
  /**
   * Start a token for it.
   * @default undefined — the rules are read, not changed
   */
  onCreate?: () => void;
}

/**
 * The tokens usable from the addresses of a rule, and the button that creates
 * one for them.
 * @param props - See {@link LineTokensProps}.
 * @returns Them, to set beside a line's tag, or under whose rule it is.
 */
export function LineTokens(props: LineTokensProps) {
  const { tokens, name, onSelect, onCreate } = props;
  return (
    <>
      {tokens.map(({ id, label, hint, addresses }) => (
        <button
          key={id}
          type="button"
          className="monitor-link monitor-nowrap"
          data-testid="monitor-line-token"
          title={`…${hint ?? ''} from ${addresses.join(', ') || 'any address'}`}
          onClick={() => onSelect(id)}
        >
          <Icon icon="key" size={12} /> {label}
        </button>
      ))}
      {onCreate !== undefined && (
        <Button
          size="small"
          variant="minimal"
          icon="add"
          text="Create a token"
          aria-label={`Create a token for ${name}`}
          onClick={onCreate}
        />
      )}
    </>
  );
}
