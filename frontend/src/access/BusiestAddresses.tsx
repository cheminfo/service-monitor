import { Button, HTMLTable } from '@blueprintjs/core';
import { formatInteger, formatRelativeTime } from 'react-cheminfo/core';

import type { AccessRange, RequestAddress } from '../types.ts';

/**
 * The busiest addresses, the ranges they fall in, and what adding a rule
 * for one does.
 */
export interface BusiestAddressesProps {
  addresses: readonly RequestAddress[];
  ranges: readonly AccessRange[];
  /**
   * Starts a rule for this one address.
   * @default undefined — the addresses are read, not given rules
   */
  onAddRule?: (address: string) => void;
}

/**
 * The addresses that sent the most requests in the period, the busiest
 * first, with the range each falls in.
 * @param props - See {@link BusiestAddressesProps}.
 * @returns The table, or a note when no request came.
 */
export function BusiestAddresses(props: BusiestAddressesProps) {
  const { addresses, ranges, onAddRule } = props;
  if (addresses.length === 0) {
    return <p className="monitor-note">No address sent a request.</p>;
  }
  const labels = new Map<number, string>();
  for (const range of ranges) labels.set(range.id, range.label);
  return (
    <div className="monitor-scroll">
      <HTMLTable compact striped className="monitor-table">
        <thead>
          <tr>
            <th>Address</th>
            <th>Range</th>
            <th className="monitor-table__count">Requests</th>
            <th className="monitor-table__count">Refused</th>
            <th className="monitor-table__count">Over limit</th>
            <th className="monitor-table__count">5xx</th>
            <th>Last</th>
            {onAddRule !== undefined && <th />}
          </tr>
        </thead>
        <tbody>
          {addresses.map((address) => (
            <tr key={address.address} data-testid="monitor-address">
              <td className="monitor-nowrap">
                <code>{address.address}</code>
              </td>
              <td>
                {address.rangeId === null ? (
                  <span className="monitor-faint">none</span>
                ) : (
                  labels.get(address.rangeId)
                )}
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
