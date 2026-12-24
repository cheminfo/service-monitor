import { Icon, Tag } from '@blueprintjs/core';
import type { ReactNode } from 'react';

import { ACCESS_TAGS, refusalWords } from '../access/accessWords.ts';
import type { RequestEntry } from '../types.ts';

import { groupName } from './period.ts';

/**
 * Draws what a request asked for, such as the molecule it sent.
 * @param request - the request
 * @returns the picture, or null when the request has none
 */
export type RequestPicture = (request: RequestEntry) => ReactNode;

/**
 * What a click on a request's address or rule does.
 */
export interface RequestFilterLinks {
  /**
   * Called with an address that is clicked, to show its requests alone.
   * @default undefined — the addresses are plain text
   */
  onAddress?: (address: string) => void;
  /**
   * Called with a rule that is clicked, to show its requests alone.
   * @default undefined — the rules are plain text
   */
  onRule?: (ruleId: number) => void;
}

/**
 * The method, the path and the part a request asked for.
 * @param props - The request.
 * @param props.request - The request.
 * @returns The words.
 */
export function RequestPath(props: { request: RequestEntry }) {
  const { request } = props;
  return (
    <>
      <span className="monitor-faint">{request.method}</span> {request.path}
      {request.part !== null && (
        <Tag minimal className="monitor-part">
          {request.part}
        </Tag>
      )}
    </>
  );
}

/**
 * What the host kept about a request, folded.
 * @param props - The request.
 * @param props.request - The request.
 * @returns The detail, or nothing when none was kept.
 */
export function RequestDetail(props: { request: RequestEntry }) {
  const { detail } = props.request;
  if (detail === null) return null;
  return (
    <details>
      <summary>Detail</summary>
      <pre>{JSON.stringify(detail, null, 2)}</pre>
    </details>
  );
}

/**
 * What answered a request, or a faint word when nothing was named.
 * @param props - The request.
 * @param props.request - The request.
 * @returns The source.
 */
export function RequestSource(props: { request: RequestEntry }) {
  const { source } = props.request;
  if (source === null) {
    return <span className="monitor-faint">{groupName('')}</span>;
  }
  return <Tag minimal>{source}</Tag>;
}

/**
 * The client's address, which filters the list when clicked.
 * @param props - The request, and what a click does.
 * @param props.request - The request.
 * @param props.onAddress - Shows the address's requests alone.
 * @returns The address.
 */
export function RequestAddress(props: {
  request: RequestEntry;
  onAddress: RequestFilterLinks['onAddress'];
}) {
  const { request, onAddress } = props;
  return (
    <FilterLink
      text={request.address}
      title="Show this address's requests alone"
      onClick={onAddress && (() => onAddress(request.address))}
    />
  );
}

/**
 * Whether a request was served, or why not, and the rule that decided.
 * @param props - The request, and what a click on the rule does.
 * @param props.request - The request.
 * @param props.onRule - Shows the rule's requests alone.
 * @returns The access.
 */
export function RequestAccess(props: {
  request: RequestEntry;
  onRule: RequestFilterLinks['onRule'];
}) {
  const { request, onRule } = props;
  const { access, refusal, rule, ruleId } = request;
  return (
    <>
      <Tag minimal intent={ACCESS_TAGS[access].intent}>
        {refusal === null ? ACCESS_TAGS[access].text : refusalWords(refusal)}
      </Tag>{' '}
      {ruleId !== null && (
        <FilterLink
          text={ruleText(request)}
          title={
            rule?.isToken
              ? "Show this token's requests alone"
              : "Show this rule's requests alone"
          }
          onClick={onRule && (() => onRule(ruleId))}
        />
      )}
    </>
  );
}

/**
 * A value that filters the list when clicked, or plain text.
 * @param props - The value, and what a click does.
 * @param props.text - The value.
 * @param props.title - What a click does, in words.
 * @param props.onClick - Filters the list; plain text when absent.
 * @returns The value.
 */
function FilterLink(props: {
  text: ReactNode;
  title: string;
  onClick: (() => void) | undefined;
}) {
  const { text, title, onClick } = props;
  if (onClick === undefined) return text;
  return (
    <button
      type="button"
      className="monitor-link"
      title={title}
      onClick={onClick}
    >
      {text}
    </button>
  );
}

/**
 * Which rule decided a request: its label, a key before a token's name, or
 * its id once it was removed.
 * @param request - the request
 * @returns the words
 */
function ruleText(request: RequestEntry): ReactNode {
  const { rule, ruleId } = request;
  if (rule === null) return `#${ruleId}`;
  if (!rule.isToken) return rule.label;
  return (
    <span className="monitor-nowrap">
      <Icon icon="key" size={12} /> {rule.label}
    </span>
  );
}
