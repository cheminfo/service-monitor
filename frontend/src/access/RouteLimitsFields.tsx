import { HTMLSelect, InputGroup } from '@blueprintjs/core';

import { capitalize, spellInterval } from '../jobs/jobWords.ts';

import { WINDOWS } from './limitDraft.ts';
import { routeNames } from './routeNames.ts';
import type { RouteDraft, RowPolicy, RuleDraft } from './ruleDraft.ts';
import { changeRoute, followedRow, rowName } from './ruleDraft.ts';

/**
 * What a rule allows, held by the form around it.
 */
export interface RouteLimitsFieldsProps {
  draft: RuleDraft;
  /**
   * What the parts of the routes are, such as `algorithm`; null when no route
   * has any.
   */
  partName: string | null;
  onChange: (draft: RuleDraft) => void;
}

/**
 * What a rule allows, a row for every route then one for each route and each
 * of its parts, a field for each window. A number typed in a row holds it to
 * limits; a row without a policy of its own shows what it follows in grey.
 * @param props - See {@link RouteLimitsFieldsProps}.
 * @returns The fields, in a table.
 */
export function RouteLimitsFields(props: RouteLimitsFieldsProps) {
  const { draft, partName, onChange } = props;
  const windows = new Set(WINDOWS);
  const guarded: string[] = [];
  for (const { route, limits } of draft.routes) {
    if (route !== null) guarded.push(route);
    for (const windowMs of Object.keys(limits)) windows.add(Number(windowMs));
  }
  const columns = [...windows].toSorted((a, b) => a - b);
  const nameOf = routeNames(guarded);
  return (
    <div className="monitor-scroll">
      <table className="monitor-limits">
        <thead>
          <tr>
            <th>Route</th>
            {partName !== null && <th>{capitalize(partName)}</th>}
            <th>May send</th>
            {columns.map((windowMs) => (
              <th key={windowMs}>{spellInterval(windowMs)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {draft.routes.map((row) => (
            <LimitsRow
              key={rowName(row)}
              row={row}
              followed={followedRow(draft, row)}
              columns={columns}
              nameOf={nameOf}
              hasParts={partName !== null}
              isOptional={row.route !== null || draft.kind !== 'everyone'}
              onChange={(change) => onChange(changeRoute(draft, row, change))}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One row of the fields.
 * @param props - The row, and what surrounds it.
 * @param props.row - The row.
 * @param props.followed - The row that decides when this one has no policy.
 * @param props.columns - The windows, in milliseconds.
 * @param props.nameOf - The short name of a route.
 * @param props.hasParts - Whether the table has a column for the parts.
 * @param props.isOptional - Whether the rule may say nothing of it.
 * @param props.onChange - Called with what is picked or typed.
 * @returns The row.
 */
function LimitsRow(props: {
  row: RouteDraft;
  followed: RouteDraft | undefined;
  columns: readonly number[];
  nameOf: (route: string) => string;
  hasParts: boolean;
  isOptional: boolean;
  onChange: (change: Parameters<typeof changeRoute>[2]) => void;
}) {
  const { row, followed, columns, nameOf, hasParts, isOptional } = props;
  const { onChange } = props;
  const { route, part, policy, limits } = row;
  const name = rowName({ route: route && nameOf(route), part });
  return (
    <tr
      data-testid="monitor-limits-row"
      className={part === null ? undefined : 'monitor-limits__part'}
    >
      <th scope="row" title={route ?? undefined}>
        {route === null ? 'Every route' : nameOf(route)}
      </th>
      {hasParts && (
        <td>{part ?? <span className="monitor-faint">any</span>}</td>
      )}
      <td>
        <HTMLSelect
          minimal
          aria-label={`What ${name} may be sent`}
          value={policy}
          onChange={(event) =>
            onChange({ policy: event.currentTarget.value as RowPolicy })
          }
        >
          <option value="limit">At most</option>
          <option value="allow">Unlimited</option>
          <option value="block">Refused</option>
          {isOptional && (
            <option value="none">{noneWords(row, followed)}</option>
          )}
        </HTMLSelect>
      </td>
      {columns.map((windowMs) => (
        <td key={windowMs}>
          <InputGroup
            size="small"
            inputMode="numeric"
            className="monitor-limits__number"
            aria-label={`Requests of ${name} in ${spellInterval(windowMs)}`}
            placeholder={
              policy === 'none' && followed?.policy === 'limit'
                ? followed.limits[windowMs]
                : undefined
            }
            value={policy === 'limit' ? (limits[windowMs] ?? '') : ''}
            onValueChange={(text) => onChange({ windowMs, text })}
          />
        </td>
      ))}
    </tr>
  );
}

/**
 * What becomes of a row without a policy of its own.
 * @param row - the row
 * @param followed - the row that decides for it
 * @returns the words of its option
 */
function noneWords(row: RouteDraft, followed: RouteDraft | undefined): string {
  if (followed === undefined) {
    return row.needsToken ? 'Needs a token' : 'Not in this rule';
  }
  return followed.route === null ? 'As every route' : 'As its route';
}
