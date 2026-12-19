import { Alert } from '@blueprintjs/core';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { messageOf } from '../requests/useLoaded.ts';

/**
 * Ask before a rule is removed, and say why when it was not.
 * @param props - The question, and what removes the rule.
 * @param props.children - What is removed, and what follows.
 * @param props.onRemove - Removes it: rejects with the server's sentence.
 * @param props.onClose - Called once it is removed, or kept.
 * @returns The question, open.
 */
export function RemoveRule(props: {
  children: ReactNode;
  onRemove: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { children, onRemove, onClose } = props;
  const [error, setError] = useState<string>();
  const [isRemoving, setIsRemoving] = useState(false);
  return (
    <Alert
      isOpen
      intent="danger"
      icon="trash"
      confirmButtonText="Remove"
      cancelButtonText="Keep it"
      loading={isRemoving}
      onCancel={onClose}
      onConfirm={() => {
        setIsRemoving(true);
        onRemove().then(onClose, (error_: unknown) => {
          setIsRemoving(false);
          setError(messageOf(error_));
        });
      }}
    >
      {children}
      {error !== undefined && <p>It was not removed: {error}</p>}
    </Alert>
  );
}
