import { spellInterval } from '../jobs/jobWords.ts';

import { LimitsLine } from './LimitsLine.tsx';
import { WINDOWS } from './limitDraft.ts';
import { limitTree } from './limitTree.ts';
import { routeNames } from './routeNames.ts';
import { changeRoute, followedRow } from './rowChange.ts';
import type { RuleDraft } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';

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
 * What a rule allows, as a tree: every route, under it each route, and under
 * each route its parts. A line that says nothing of its own follows the one
 * it is under, and shows in grey what comes of it. Only a line held to limits
 * has fields, one for each window.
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
            <th rowSpan={2}>
              {partName === null ? 'Route' : `Route and ${partName}`}
            </th>
            <th rowSpan={2}>May send</th>
            <th colSpan={columns.length} className="monitor-limits__windows">
              Requests in
            </th>
          </tr>
          <tr>
            {columns.map((windowMs) => (
              <th key={windowMs}>{spellInterval(windowMs)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {limitTree(draft.routes).map((line) => (
            <LimitsLine
              key={rowName(line.row)}
              line={line}
              followed={followedRow(draft, line.row)}
              columns={columns}
              nameOf={nameOf}
              onChange={(change) =>
                onChange(changeRoute(draft, line.row, change))
              }
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
