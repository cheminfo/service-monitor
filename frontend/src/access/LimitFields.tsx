import { HTMLSelect, InputGroup } from '@blueprintjs/core';

import type { RateLimitScope } from '../types.ts';

import { LIMIT_WINDOWS } from './accessWords.ts';

/**
 * The fields of a limit, held by the form around them.
 */
export interface LimitFieldsProps {
  /**
   * Prefixes the fields' ids, so two forms on one page do not share them.
   */
  idPrefix: string;
  /**
   * The number of requests, as typed.
   */
  requests: string;
  onRequestsChange: (requests: string) => void;
  windowMs: number;
  onWindowChange: (windowMs: number) => void;
  /**
   * Whether each address counts its own, or the range counts them together.
   * @default undefined — per address, with no choice shown
   */
  scope?: RateLimitScope;
  onScopeChange?: (scope: RateLimitScope) => void;
}

/**
 * A limit's rows of a form: how many requests, over which window, and, for
 * a range, whether its addresses count apart or together.
 * @param props - See {@link LimitFieldsProps}.
 * @returns The rows.
 */
export function LimitFields(props: LimitFieldsProps) {
  const {
    idPrefix,
    requests,
    onRequestsChange,
    windowMs,
    onWindowChange,
    scope,
    onScopeChange,
  } = props;
  return (
    <>
      <label htmlFor={`${idPrefix}-requests`}>Requests</label>
      <span className="monitor-form__inline">
        <InputGroup
          size="small"
          id={`${idPrefix}-requests`}
          inputMode="numeric"
          className="monitor-form__number"
          value={requests}
          onValueChange={onRequestsChange}
        />
        <span>every</span>
        <HTMLSelect
          minimal
          aria-label="Window"
          value={windowMs}
          onChange={(event) =>
            onWindowChange(Number(event.currentTarget.value))
          }
        >
          {LIMIT_WINDOWS.map((window) => (
            <option key={window.windowMs} value={window.windowMs}>
              {window.title}
            </option>
          ))}
        </HTMLSelect>
      </span>
      {scope !== undefined && onScopeChange !== undefined && (
        <>
          <label htmlFor={`${idPrefix}-scope`}>Counted</label>
          <HTMLSelect
            minimal
            id={`${idPrefix}-scope`}
            value={scope}
            onChange={(event) =>
              onScopeChange(event.currentTarget.value as RateLimitScope)
            }
          >
            <option value="address">for each address apart</option>
            <option value="range">for the whole range together</option>
          </HTMLSelect>
        </>
      )}
    </>
  );
}
