import { Button, Callout } from '@blueprintjs/core';
import { useCopyToClipboard } from 'react-cheminfo/ui';

/**
 * A token just created, to copy.
 * @param props - The token.
 * @param props.label - Whose it is.
 * @param props.token - The token itself.
 * @returns The token, and how it is sent.
 */
export function CreatedToken(props: { label: string; token: string }) {
  const { label, token } = props;
  const { copied, failed, copy } = useCopyToClipboard();
  return (
    <Callout
      intent="success"
      icon="key"
      title={`The token of ${label}`}
      data-testid="monitor-created-token"
    >
      <p>The list of tokens under the rule copies it again.</p>
      <p>
        <code className="monitor-token">{token}</code>
      </p>
      <p className="monitor-note">
        Its holder sends it as <code>Authorization: Bearer &lt;token&gt;</code>.
      </p>
      {failed && (
        <p className="monitor-note">
          The clipboard refused it: select the text and copy it.
        </p>
      )}
      <Button
        size="small"
        intent="success"
        icon={copied ? 'tick' : 'clipboard'}
        text={copied ? 'Copied' : 'Copy'}
        onClick={() => void copy(token)}
      />
    </Callout>
  );
}
