import { Button, HTMLTable } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';
import { useDocumentListNavigation } from 'react-cheminfo/ui';

import { StickyHead } from '../StickyHead.tsx';
import { SortHead } from '../table/SortHead.tsx';
import type { TableSort } from '../table/useTableQuery.ts';
import type { AccessRule, RefusedAddress } from '../types.ts';

import { RuleName } from './RuleName.tsx';
import { refusalWords } from './accessWords.ts';

const COUNT = { isFigure: true, isCount: true } as const;

/**
 * The addresses refused, which one is picked, and what adding a rule does.
 */
export interface RefusedTableProps {
  addresses: readonly RefusedAddress[];
  rules: readonly AccessRule[];
  sort: TableSort;
  onSort: (sort: TableSort) => void;
  selected: string | undefined;
  onSelect: (address: string | undefined) => void;
  /**
   * Starts a rule for this one address.
   * @default undefined — the addresses are read, not given rules
   */
  onAddRule?: (address: string) => void;
}

/**
 * A page of the addresses refused, why, and what they were served beside. A
 * click on a head orders them by it. A click on a row, or Enter on it, charts the address; ArrowUp and ArrowDown
 * move to the next one.
 * @param props - See {@link RefusedTableProps}.
 * @returns The table, or nothing when no address was refused.
 */
export function RefusedTable(props: RefusedTableProps) {
  const { addresses, rules, selected, onSelect, onAddRule } = props;
  const { sort, onSort } = props;
  const ordered = { sort, onSort };
  const containerRef = useDocumentListNavigation<HTMLDivElement>({
    length: selected === undefined ? 0 : addresses.length,
    selectedIndex: addresses.findIndex((one) => one.address === selected),
    onSelect: (index) => onSelect(addresses[index]?.address),
  });
  if (addresses.length === 0) return null;
  return (
    <div className="monitor-scroll" ref={containerRef}>
      <HTMLTable compact striped interactive className="monitor-table">
        <StickyHead>
          <tr>
            <SortHead column="address" title="Address" {...ordered} />
            <SortHead column="rule" title="Rule" {...ordered} />
            <SortHead
              column="refused"
              title="Refused"
              {...COUNT}
              {...ordered}
            />
            <SortHead column="why" title="Why" {...ordered} />
            <SortHead
              column="busiestHour"
              title="In its busiest hour"
              {...COUNT}
              {...ordered}
            />
            <SortHead column="served" title="Served" {...COUNT} {...ordered} />
            <SortHead column="firstAt" title="First" isFigure {...ordered} />
            <SortHead column="lastAt" title="Last" isFigure {...ordered} />
            {onAddRule !== undefined && <th />}
          </tr>
        </StickyHead>
        <tbody>
          {addresses.map((refused) => {
            const { address, ruleId, busiestHour, served } = refused;
            const { firstAt, lastAt } = refused;
            const isSelected = address === selected;
            const toggle = () => onSelect(isSelected ? undefined : address);
            return (
              <tr
                key={address}
                data-testid="monitor-refused"
                aria-selected={isSelected}
                tabIndex={0}
                className={isSelected ? 'monitor-row--selected' : undefined}
                onClick={(event) => {
                  if (!(event.target as Element).closest('button')) toggle();
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggle();
                  }
                }}
              >
                <td>
                  <code className="monitor-nowrap">{address}</code>
                </td>
                <td>
                  <RuleName ruleId={ruleId} rules={rules} />
                </td>
                <td className="monitor-table__count">
                  {formatInteger(refused.refused)}
                </td>
                <td>{reasonsOf(refused)}</td>
                <td className="monitor-table__count">
                  {formatInteger(busiestHour)}
                </td>
                <td className="monitor-table__count">
                  {formatInteger(served)}
                </td>
                <td className="monitor-nowrap">
                  {formatRelativeTime(firstAt)}
                </td>
                <td className="monitor-nowrap">{formatRelativeTime(lastAt)}</td>
                {onAddRule !== undefined && (
                  <td>
                    <Button
                      size="small"
                      variant="minimal"
                      icon="add"
                      text="Rule"
                      aria-label={`Add a rule for ${address}`}
                      onClick={() => onAddRule(address)}
                    />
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

/**
 * Why an address was refused: the reason alone, or each with its count.
 * @param refused - the address
 * @returns e.g. `Over its limit 120, Address refused 3`
 */
function reasonsOf(refused: RefusedAddress): string {
  const entries = Object.entries(refused.byRefusal).toSorted(
    (a, b) => b[1] - a[1],
  );
  if (entries.length === 1) return refusalWords(entries[0]?.[0] ?? '');
  const parts: string[] = [];
  for (const [reason, count] of entries) {
    parts.push(`${refusalWords(reason)} ${formatInteger(count)}`);
  }
  return parts.join(', ');
}
