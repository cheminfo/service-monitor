import { Button, HTMLTable, Tag } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';
import { useDocumentListNavigation } from 'react-cheminfo/ui';

import type { AccessRangesResponse } from '../types.ts';

import { POLICY_TAGS, limitWords } from './accessWords.ts';

type RangeRow = AccessRangesResponse['ranges'][number];

/**
 * The ranges, which one is picked, and what the reader may do with them.
 */
export interface RangesTableProps {
  ranges: readonly RangeRow[];
  /**
   * The range whose requests are charted.
   */
  selectedId: number | undefined;
  onSelect: (id: number | undefined) => void;
  /**
   * The current instant, in unix milliseconds, to mark the expired ranges.
   */
  now: number;
  /**
   * @default undefined — the ranges are read, not changed
   */
  onEdit?: (range: RangeRow) => void;
  /**
   * @default undefined — the ranges are read, not changed
   */
  onRemove?: (range: RangeRow) => void;
}

/**
 * Every range: its addresses, whose they are, its rule and limit, when it
 * ends, and what its addresses asked over the period. A click on a row, or
 * Enter on it, charts the range's requests; ArrowUp and ArrowDown move to the
 * next one.
 * @param props - See {@link RangesTableProps}.
 * @returns The table, or a note when there is no range.
 */
export function RangesTable(props: RangesTableProps) {
  const { ranges, selectedId, onSelect, now, onEdit, onRemove } = props;
  const containerRef = useDocumentListNavigation<HTMLDivElement>({
    length: ranges.length,
    selectedIndex: ranges.findIndex((range) => range.id === selectedId),
    onSelect: (index) => onSelect(ranges[index]?.id),
  });
  const toggle = (range: RangeRow) =>
    onSelect(range.id === selectedId ? undefined : range.id);
  if (ranges.length === 0) {
    return (
      <p className="monitor-note">
        No range has a rule: every address follows the settings.
      </p>
    );
  }
  const canChange = onEdit !== undefined || onRemove !== undefined;
  return (
    <div className="monitor-scroll" ref={containerRef}>
      <HTMLTable compact striped interactive className="monitor-table">
        <thead>
          <tr>
            <th>Addresses</th>
            <th>Whose</th>
            <th>Rule</th>
            <th>Limit</th>
            <th>Ends</th>
            <th className="monitor-table__count">Requests</th>
            <th className="monitor-table__count">Refused</th>
            <th className="monitor-table__count">Over limit</th>
            <th className="monitor-table__count">Clients</th>
            <th>Last</th>
            {canChange && <th />}
          </tr>
        </thead>
        <tbody>
          {ranges.map((range) => {
            const isExpired =
              range.expiresAt !== null && range.expiresAt <= now;
            return (
              <tr
                key={range.id}
                data-testid="monitor-range"
                aria-selected={range.id === selectedId}
                tabIndex={0}
                className={
                  range.id === selectedId ? 'monitor-row--selected' : undefined
                }
                onClick={(event) => {
                  if (!(event.target as Element).closest('button')) {
                    toggle(range);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggle(range);
                  }
                }}
              >
                <td className="monitor-nowrap">
                  <code>{range.cidr}</code>
                </td>
                <td title={range.note || undefined}>{range.label}</td>
                <td>
                  <Tag
                    minimal
                    intent={
                      isExpired ? 'none' : POLICY_TAGS[range.policy].intent
                    }
                  >
                    {POLICY_TAGS[range.policy].text}
                  </Tag>
                </td>
                <td className="monitor-nowrap">{limitWords(range.limit)}</td>
                <td className="monitor-nowrap">
                  {range.expiresAt === null
                    ? 'Never'
                    : isExpired
                      ? `Ended ${formatRelativeTime(range.expiresAt)}`
                      : formatRelativeTime(range.expiresAt)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(range.counts.requests)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(range.counts.blocked)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(range.counts.limited)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(range.counts.addresses)}
                </td>
                <td className="monitor-nowrap">
                  {range.counts.lastAt === null
                    ? '—'
                    : formatRelativeTime(range.counts.lastAt)}
                </td>
                {canChange && (
                  <td className="monitor-nowrap">
                    {onEdit !== undefined && (
                      <Button
                        size="small"
                        variant="minimal"
                        icon="edit"
                        aria-label={`Change ${range.cidr}`}
                        onClick={() => onEdit(range)}
                      />
                    )}
                    {onRemove !== undefined && (
                      <Button
                        size="small"
                        variant="minimal"
                        icon="trash"
                        intent="danger"
                        aria-label={`Remove ${range.cidr}`}
                        onClick={() => onRemove(range)}
                      />
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </HTMLTable>
    </div>
  );
}
