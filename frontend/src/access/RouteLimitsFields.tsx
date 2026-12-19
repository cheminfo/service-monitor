import { HTMLSelect, InputGroup } from '@blueprintjs/core';

import { spellInterval } from '../jobs/jobWords.ts';

import { WINDOWS } from './limitDraft.ts';
import { routeNames } from './routeNames.ts';
import type { RouteDraft, RowPolicy, RuleDraft } from './ruleDraft.ts';
import { changeRoute } from './ruleDraft.ts';

/**
 * What a rule allows, held by the form around it.
 */
export interface RouteLimitsFieldsProps {
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
}

/**
 * What a rule allows, a row for every route then one for each, a field for
 * each window. A number typed in a row holds it to limits; a row left as
 * every route shows what it follows in grey.
 * @param props - See {@link RouteLimitsFieldsProps}.
 * @returns The fields, in a table.
 */
export function RouteLimitsFields(props: RouteLimitsFieldsProps) {
  const { draft, onChange } = props;
  const windows = new Set(WINDOWS);
  const guarded: string[] = [];
  for (const { route, limits } of draft.routes) {
    if (route !== null) guarded.push(route);
    for (const windowMs of Object.keys(limits)) windows.add(Number(windowMs));
  }
  const columns = [...windows].toSorted((a, b) => a - b);
  const nameOf = routeNames(guarded);
  const every = draft.routes[0];
  return (
    <div className="monitor-scroll">
      <table className="monitor-limits">
        <thead>
          <tr>
            <th>Route</th>
            <th>May send</th>
            {columns.map((windowMs) => (
              <th key={windowMs}>{spellInterval(windowMs)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {draft.routes.map((row) => {
            const { route, policy, limits } = row;
            const name = route === null ? 'every route' : nameOf(route);
            return (
              <tr key={route} data-testid="monitor-limits-row">
                <th scope="row" title={route ?? undefined}>
                  {route === null ? 'Every route' : name}
                </th>
                <td>
                  <HTMLSelect
                    minimal
                    aria-label={`What ${name} may be sent`}
                    value={policy}
                    onChange={(event) =>
                      onChange(
                        changeRoute(draft, route, {
                          policy: event.currentTarget.value as RowPolicy,
                        }),
                      )
                    }
                  >
                    <option value="limit">At most</option>
                    <option value="allow">Unlimited</option>
                    <option value="block">Refused</option>
                    {(route !== null || draft.kind !== 'everyone') && (
                      <option value="none">{noneWords(route, every)}</option>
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
                        policy === 'none' && every?.policy === 'limit'
                          ? every.limits[windowMs]
                          : undefined
                      }
                      value={policy === 'limit' ? (limits[windowMs] ?? '') : ''}
                      onValueChange={(text) =>
                        onChange(changeRoute(draft, route, { windowMs, text }))
                      }
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * What a row without a policy of its own follows.
 * @param route - the row's route; null for the first row
 * @param every - the first row
 * @returns the words of its option
 */
function noneWords(
  route: string | null,
  every: RouteDraft | undefined,
): string {
  if (route !== null && every?.policy !== 'none') return 'As every route';
  return 'Not in this rule';
}
