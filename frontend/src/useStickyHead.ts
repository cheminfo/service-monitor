import type { RefObject } from 'react';
import { useEffect } from 'react';

/**
 * Measures how far the head of a table may follow the page as it scrolls.
 *
 * - CSS moves the head, with a scroll-driven animation, in the same frame as
 *   the scroll (`.monitor-sticky-head`).
 * - `position: sticky` cannot do it in a box that scrolls sideways: the head
 *   would stick to the box, never to the page.
 * - The distance is the table's height minus the head's, set on the head as
 *   `--monitor-head-room`, and measured again when the table changes size.
 * @param headRef - The table's `thead`.
 */
export function useStickyHead(
  headRef: RefObject<HTMLTableSectionElement | null>,
): void {
  useEffect(() => {
    const head = headRef.current;
    const table = head?.parentElement;
    if (!head || !table) return;

    function measure(): void {
      if (!head || !table) return;
      const room = Math.max(0, table.offsetHeight - head.offsetHeight);
      head.style.setProperty('--monitor-head-room', `${room}px`);
    }

    measure();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(table);
    return () => observer?.disconnect();
  }, [headRef]);
}
