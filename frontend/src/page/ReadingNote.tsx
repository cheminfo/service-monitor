import { Callout } from '@blueprintjs/core';
import { formatRelativeTime } from 'react-cheminfo/core';

/**
 * What the note says of a reading.
 */
export interface ReadingNoteProps {
  /**
   * What was read, as the title of its error names it: `The status`.
   */
  subject: string;
  /**
   * When it last answered, in unix milliseconds; undefined until it does.
   */
  readAt: number | undefined;
  /**
   * Why the latest reading failed, or undefined when it answered.
   */
  error: string | undefined;
  /**
   * What follows the time: the machine read, and when it is read again.
   * @default ''
   */
  details?: string;
}

/**
 * When a section's figures were read, and why they were not.
 * @param props - See {@link ReadingNoteProps}.
 * @returns The note.
 */
export function ReadingNote(props: ReadingNoteProps) {
  const { subject, readAt, error, details = '' } = props;
  return (
    <>
      <p className="monitor-note">
        {readAt === undefined
          ? 'Reading…'
          : `Read ${formatRelativeTime(readAt)}${details}.`}
      </p>
      {error !== undefined && (
        <Callout
          intent="danger"
          icon="error"
          title={`${subject} could not be read`}
        >
          {error}
        </Callout>
      )}
    </>
  );
}
