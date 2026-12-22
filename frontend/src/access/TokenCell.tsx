import { Button } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { writeBlobToClipboard } from 'react-cheminfo/core';
import { useCopyToClipboard } from 'react-cheminfo/ui';

import { messageOf } from '../requests/useLoaded.ts';
import type { AccessRuleView } from '../types.ts';

const TEXT = 'text/plain';

/**
 * A token in a list: its last characters, and a button that copies it whole.
 *
 * - The token is read from the server at the click, never before.
 * - A clipboard that refuses it leaves it shown, to be selected.
 * @param props - The token.
 * @param props.token - Its rule.
 * @param props.onRead - Read it from the server; undefined for a reader who may not copy it.
 * @returns The cell's content.
 */
export function TokenCell(props: {
  token: AccessRuleView;
  onRead: ((token: AccessRuleView) => Promise<string>) | undefined;
}) {
  const { token, onRead } = props;
  const { label, hint, isTokenKept } = token;
  const { copied, copy } = useCopyToClipboard();
  const [instead, setInstead] = useState<ReactNode>();
  const copyWhole = async (read: Promise<string>) => {
    // The clipboard takes the promise: Safari refuses a write that waited.
    const blob = read.then((text) => new Blob([text], { type: TEXT }));
    const isCopied = await copy(() =>
      writeBlobToClipboard(blob, { type: TEXT }),
    );
    if (isCopied) return setInstead(undefined);
    return read.then(
      (text) => setInstead(<code className="monitor-token">{text}</code>),
      (error: unknown) => setInstead(messageOf(error)),
    );
  };
  return (
    <>
      <code>…{hint}</code>
      {onRead !== undefined && (
        <Button
          size="small"
          variant="minimal"
          icon={copied ? 'tick' : 'clipboard'}
          text={copied ? 'Copied' : 'Copy'}
          disabled={!isTokenKept}
          title={
            isTokenKept
              ? 'Copy the whole token'
              : 'Created before tokens were kept: create another one'
          }
          aria-label={`Copy the token ${label}`}
          onClick={() => void copyWhole(onRead(token))}
        />
      )}
      {instead !== undefined && <div className="monitor-note">{instead}</div>}
    </>
  );
}
