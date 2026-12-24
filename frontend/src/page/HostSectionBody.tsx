import { Spinner } from '@blueprintjs/core';

import { ReadingNote } from './ReadingNote.tsx';
import type { HostSection } from './hostSections.ts';

/**
 * A section of the host's own: how its reading stands, then its content, once
 * the reading answered.
 * @param props - The section.
 * @param props.section - What the host gave.
 * @returns The section.
 */
export function HostSectionBody(props: { section: HostSection }) {
  const { title, content, reading } = props.section;
  if (reading === undefined) return content;
  const { readAt, error } = reading;
  return (
    <>
      <ReadingNote subject={title} readAt={readAt} error={error} />
      {readAt !== undefined && content}
      {readAt === undefined && error === undefined && <Spinner size={24} />}
    </>
  );
}
