import type { ReactNode } from 'react';
import { useRef } from 'react';

import { useStickyHead } from './useStickyHead.ts';

/**
 * A table's head that stays in sight while the page scrolls, even when the
 * table sits in a box that scrolls sideways (`useStickyHead`).
 * @param props - The head's rows.
 * @param props.children - The head's rows.
 * @returns The `thead`.
 */
export function StickyHead(props: { children: ReactNode }) {
  const headRef = useRef<HTMLTableSectionElement>(null);
  useStickyHead(headRef);
  return (
    <thead ref={headRef} className="monitor-sticky-head">
      {props.children}
    </thead>
  );
}
