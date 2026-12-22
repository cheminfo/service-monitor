import type { KeyboardEvent, PointerEvent } from 'react';
import { Fragment, useRef } from 'react';
import { formatInteger } from 'react-cheminfo/core';

import type { ParsedRange } from './addressRange.ts';
import type { RangeSpan } from './rangeSpan.ts';
import { spanOf } from './rangeSpan.ts';

/**
 * A range, and what changes its prefix.
 */
export interface RangeBitsProps {
  range: ParsedRange;
  /**
   * What the range is called to a screen reader.
   */
  label: string;
  /**
   * Called with the bits to fix.
   */
  onChange: (bits: number) => void;
}

/**
 * A range of addresses, drawn: its fixed bits filled, the free ones pale, what
 * each number of the address may be above them, then its first and its last
 * address and how many it holds.
 *
 * - A click on a free bit fixes the range up to it, on a fixed one frees it
 *   and all after it. Dragging goes on doing the same.
 * - The arrow keys move the limit by one bit.
 * @param props - See {@link RangeBitsProps}.
 * @returns The drawing.
 */
export function RangeBits(props: RangeBitsProps) {
  const { range, label, onChange } = props;
  const { bits, kind } = range;
  const isFixing = useRef(false);
  const span = spanOf(range);
  const most = bits + span.freeBits;
  const moveTo = (wanted: number) => {
    const next = Math.min(Math.max(wanted, 0), most);
    if (next !== bits) onChange(next);
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    const cell = cellUnder(event);
    if (cell === undefined || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    isFixing.current = cell.end > bits;
    moveTo(isFixing.current ? cell.end : cell.start);
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const cell = cellUnder(event);
    if (cell !== undefined) moveTo(isFixing.current ? cell.end : cell.start);
  };
  const move = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    moveTo(bits + step);
  };
  return (
    <>
      <div
        role="slider"
        tabIndex={0}
        className={`monitor-bits monitor-bits--${kind}`}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={most}
        aria-valuenow={bits}
        aria-valuetext={`${bits} bits fixed, ${span.first} to ${span.last}`}
        onPointerDown={press}
        onPointerMove={drag}
        onKeyDown={move}
      >
        {span.groups.map(({ values, cells }, index) => (
          // The numbers of an address never move.
          <Fragment key={cells[0]?.start}>
            {index > 0 && (
              <span className="monitor-bits__dot">
                {kind === 'ipv4' ? '.' : ':'}
              </span>
            )}
            <span className="monitor-bits__group">
              <span className="monitor-bits__values">{values}</span>
              <span className="monitor-bits__cells">
                {cells.map(({ text, state, start, end }) => (
                  <span
                    key={start}
                    className={`monitor-bit monitor-bit--${state}`}
                    data-start={start}
                    data-end={end}
                  >
                    {text}
                  </span>
                ))}
              </span>
            </span>
          </Fragment>
        ))}
      </div>
      <SpanWords span={span} />
    </>
  );
}

const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};

/**
 * The first and the last address of a range, and how many it holds.
 * @param props - The range.
 * @param props.span - Its addresses.
 * @returns The words, on two lines.
 */
function SpanWords(props: { span: RangeSpan }) {
  const { first, last, freeBits } = props.span;
  return (
    <div className="monitor-span">
      <div>{freeBits === 0 ? first : `${first} – ${last}`}</div>
      <div className="monitor-span__count">
        {freeBits === 0 ? (
          'This address alone'
        ) : freeBits > 32 ? (
          <>
            2<sup>{freeBits}</sup> addresses
          </>
        ) : (
          `${formatInteger(2 ** freeBits)} addresses`
        )}
      </div>
    </div>
  );
}

/**
 * The bits under the pointer: a pointer held is captured by the drawing, so
 * the event does not name them.
 * @param event - what the pointer did
 * @returns where they start and end; undefined beside the bits
 */
function cellUnder(
  event: PointerEvent<HTMLDivElement>,
): { start: number; end: number } | undefined {
  const cell = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>('.monitor-bit');
  if (!cell || !event.currentTarget.contains(cell)) return undefined;
  return { start: Number(cell.dataset.start), end: Number(cell.dataset.end) };
}
