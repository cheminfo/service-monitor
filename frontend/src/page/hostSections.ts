import type { ReactNode } from 'react';

/**
 * A tab of the host's own, listed after the shared ones.
 */
export interface HostSection<Id extends string = string> {
  /**
   * Names the tab in `section` and `onSectionChange`; not the id of a shared
   * section.
   */
  id: Id;
  title: string;
  /**
   * What the section shows, in the panels the host draws.
   */
  content: ReactNode;
  /**
   * The reading the content is drawn from. The page then shows when it was
   * made, why it failed, and a Refresh button; and a spinner in place of the
   * content until it first answers.
   * @default undefined — the content alone
   */
  reading?: HostReading;
}

/**
 * How a host's own reading stands.
 */
export interface HostReading {
  /**
   * When it last answered, in unix milliseconds; undefined until it does.
   */
  readAt: number | undefined;
  /**
   * Why the latest reading failed, or undefined when it answered.
   */
  error: string | undefined;
  /**
   * Read it again now.
   */
  reload: () => void;
}
