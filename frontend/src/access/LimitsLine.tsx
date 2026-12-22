import { HTMLSelect, InputGroup } from '@blueprintjs/core';

import { spellInterval } from '../jobs/jobWords.ts';

import type { TreeLine } from './limitTree.ts';
import { choiceOf, choicesOf, isFollowing } from './limitTree.ts';
import type { RowChange } from './rowChange.ts';
import type { RouteDraft } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';

/**
 * A line of the tree of limits, and what surrounds it.
 */
export interface LimitsLineProps {
  line: TreeLine;
  /**
   * The row above that decides when this one says nothing; undefined for the
   * first one.
   */
  followed: RouteDraft | undefined;
  /**
   * The windows of the columns, in milliseconds.
   */
  columns: readonly number[];
  /**
   * The short name of a route.
   */
  nameOf: (route: string) => string;
  /**
   * Called with what is picked or typed.
   */
  onChange: (change: RowChange) => void;
}

/**
 * One line of the tree: its name under the one it follows, what it may send,
 * then its fields when it is held to limits, else what comes of its choice.
 * @param props - See {@link LimitsLineProps}.
 * @returns The table row.
 */
export function LimitsLine(props: LimitsLineProps) {
  const { line, followed, columns, nameOf, onChange } = props;
  const { row, strokes } = line;
  const { route, part, policy, limits } = row;
  const nameOfRow = (one: RouteDraft) =>
    rowName({ route: one.route && nameOf(one.route), part: one.part });
  const name = nameOfRow(row);
  const above = followed && nameOfRow(followed);
  const choices = choicesOf(row, above);
  const isQuiet = isFollowing(row);
  return (
    <tr
      data-testid="monitor-limits-row"
      className={`monitor-limits__level${strokes.length}${isQuiet ? ' monitor-limits__quiet' : ''}`}
    >
      <th scope="row" title={route ?? undefined}>
        <span className="monitor-tree">
          {strokes.map((stroke, level) => (
            <span
              key={LEVELS[level]}
              className={`monitor-tree__stroke monitor-tree__${stroke}`}
            />
          ))}
          {route === null ? 'Every route' : (part ?? nameOf(route))}
        </span>
      </th>
      <td>
        <HTMLSelect
          minimal
          aria-label={`What ${name} may be sent`}
          value={choiceOf(row)}
          onChange={(event) => {
            const { value } = event.currentTarget;
            const picked = choices.find(({ id }) => id === value);
            if (picked !== undefined) onChange(picked.change);
          }}
        >
          {choices.map(({ id, words }) => (
            <option key={id} value={id}>
              {words}
            </option>
          ))}
        </HTMLSelect>
      </td>
      {policy === 'limit' ? (
        columns.map((windowMs) => (
          <td key={windowMs}>
            <InputGroup
              size="small"
              inputMode="numeric"
              className="monitor-limits__number"
              aria-label={`Requests of ${name} in ${spellInterval(windowMs)}`}
              placeholder="–"
              value={limits[windowMs] ?? ''}
              onValueChange={(text) => onChange({ windowMs, text })}
            />
          </td>
        ))
      ) : isQuiet ? (
        <Outcome followed={followed} columns={columns} />
      ) : (
        <td colSpan={columns.length} />
      )}
    </tr>
  );
}

const LEVELS = ['route', 'part'] as const;

/**
 * What comes of a line that says nothing of its own: the numbers it follows in
 * their columns, or a word.
 * @param props - The line it follows.
 * @param props.followed - It.
 * @param props.columns - The windows of the columns, in milliseconds.
 * @returns The cells.
 */
function Outcome(props: {
  followed: RouteDraft | undefined;
  columns: readonly number[];
}) {
  const { followed, columns } = props;
  if (followed?.policy === 'limit') {
    return columns.map((windowMs) => (
      <td key={windowMs} className="monitor-limits__followed">
        {followed.limits[windowMs]}
      </td>
    ));
  }
  return (
    <td colSpan={columns.length} className="monitor-limits__words">
      {followed?.policy === 'allow' ? 'unlimited' : 'refused'}
    </td>
  );
}
