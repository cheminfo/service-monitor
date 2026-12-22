import { HelpIcon } from 'react-cheminfo/ui';

import type { TokenListProps } from './RuleTokens.tsx';
import { TokenList } from './RuleTokens.tsx';

/**
 * The tokens of the rule a dialog changes.
 */
export interface DialogTokensProps extends Omit<TokenListProps, 'onSelect'> {
  /**
   * Whether the rule is not kept yet: it has no token until it is.
   */
  isNew: boolean;
}

/**
 * The tokens of a rule, in the dialog that changes it: their names, their
 * last characters, when they end, and the buttons that create, copy, disable
 * and remove them.
 * @param props - See {@link DialogTokensProps}.
 * @returns The section.
 */
export function DialogTokens(props: DialogTokensProps) {
  const { isNew, ...list } = props;
  return (
    <>
      <h4 className="monitor-form__label">
        Tokens
        <HelpIcon
          content={{
            title: 'Tokens',
            body: (
              <>
                <p>
                  A request carrying a token of this rule is served as the rule
                  says, from its addresses.
                </p>
                <p>A line whose Token box is ticked serves only them.</p>
                <p>The requests of a token are counted apart from the rule.</p>
              </>
            ),
          }}
        />
      </h4>
      {isNew ? (
        <p className="monitor-note">
          Save the rule first, then create its tokens.
        </p>
      ) : (
        <div className="monitor-dialog-tokens">
          <TokenList {...list} />
        </div>
      )}
    </>
  );
}
