import { Button, HTMLTable } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import { StickyHead } from '../StickyHead.tsx';
import { SortHead } from '../table/SortHead.tsx';
import type { TableSort } from '../table/useTableQuery.ts';
import type { AccessRule, RequestAddress } from '../types.ts';

import { RuleName } from './RuleName.tsx';

const COUNT = { isFigure: true, isCount: true } as const;

/**
 * The addresses, the rules they fall in, their order, and what adding a rule
 * for one does.
 */
export interface BusiestAddressesProps {
  addresses: readonly RequestAddress[];
  rules: readonly AccessRule[];
  sort: TableSort;
  onSort: (sort: TableSort) => void;
  /**
   * Whether only the addresses of a search are listed.
   */
  isSearched: boolean;
  /**
   * Starts a rule for this one address.
   * @default undefined — the addresses are read, not given rules
   */
  onAddRule?: (address: string) => void;
}

/**
 * A page of the addresses that sent requests in the period, with the rule
 * naming each. A click on a head orders them by it.
 * @param props - See {@link BusiestAddressesProps}.
 * @returns The table, or a note when no request came.
 */
export function BusiestAddresses(props: BusiestAddressesProps) {
  const { addresses, rules, sort, onSort, isSearched, onAddRule } = props;
  const ordered = { sort, onSort };
  if (addresses.length === 0) {
    return (
      <p className="monitor-note">
        {isSearched ? 'No address matches.' : 'No address sent a request.'}
      </p>
    );
  }
  return (
    <div className="monitor-scroll">
      <HTMLTable compact striped className="monitor-table">
        <StickyHead>
          <tr>
            <SortHead column="address" title="Address" {...ordered} />
            <SortHead column="rule" title="Rule" {...ordered} />
            <SortHead
              column="requests"
              title="Requests"
              {...COUNT}
              {...ordered}
            />
            <SortHead
              column="blocked"
              title="Refused"
              {...COUNT}
              {...ordered}
            />
            <SortHead
              column="limited"
              title="Over limit"
              {...COUNT}
              {...ordered}
            />
            <SortHead
              column="serverErrors"
              title="5xx"
              {...COUNT}
              {...ordered}
            />
            <SortHead column="lastAt" title="Last" isFigure {...ordered} />
            {onAddRule !== undefined && <th />}
          </tr>
        </StickyHead>
        <tbody>
          {addresses.map((address) => (
            <tr key={address.address} data-testid="monitor-address">
              <td className="monitor-nowrap">
                <code>{address.address}</code>
              </td>
              <td>
                <RuleName ruleId={address.ruleId} rules={rules} />
              </td>
              <td className="monitor-table__count">
                {formatInteger(address.requests)}
              </td>
              <td className="monitor-table__count">
                {formatInteger(address.blocked)}
              </td>
              <td className="monitor-table__count">
                {formatInteger(address.limited)}
              </td>
              <td className="monitor-table__count">
                {formatInteger(address.serverErrors)}
              </td>
              <td className="monitor-nowrap">
                {formatRelativeTime(address.lastAt)}
              </td>
              {onAddRule !== undefined && (
                <td>
                  <Button
                    size="small"
                    variant="minimal"
                    icon="add"
                    text="Rule"
                    aria-label={`Add a rule for ${address.address}`}
                    onClick={() => onAddRule(address.address)}
                  />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </HTMLTable>
    </div>
  );
}
