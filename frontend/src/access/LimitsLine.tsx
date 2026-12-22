import { Button, Checkbox, HTMLSelect, InputGroup } from '@blueprintjs/core';

import { spellInterval } from '../jobs/jobWords.ts';

import type { TreeLine } from './limitTree.ts';
import { choicesOf } from './limitTree.ts';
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
   * Whether the line serves only the holders of a token, said by it or by
   * the line above.
   */
  needsToken: boolean;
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
  /**
   * Remove the line.
   * @default undefined — it stays: the line for every route
   */
  onRemove?: () => void;
}

/**
 * One line of the tree: its name under the one it follows, whether it needs a
 * token, what it may send, then its fields when it is held to limits, else
 * what comes of its choice, and a button that removes it. What a line takes
 * from the one above is grey.
 * @param props - See {@link LimitsLineProps}.
 * @returns The table row.
 */
export function LimitsLine(props: LimitsLineProps) {
  const { line, followed, needsToken, columns, nameOf, onChange, onRemove } =
    props;
  const { row, strokes, withRoute } = line;
  const { route, part, policy, limits } = row;
  const nameOfRow = (one: RouteDraft) =>
    rowName({ route: one.route && nameOf(one.route), part: one.part });
  const name = nameOfRow(row);
  const above = followed && nameOfRow(followed);
  const choices = choicesOf(above);
  const isQuiet = policy === 'none';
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
          {route === null
            ? 'Every route'
            : withRoute
              ? name
              : (part ?? nameOf(route))}
        </span>
      </th>
      <td
        className={`monitor-limits__token${row.needsToken === null ? ' monitor-limits__inherited' : ''}`}
      >
        <Checkbox
          checked={needsToken}
          aria-label={`${name} needs a token`}
          title={
            row.needsToken === null && above !== undefined
              ? `As ${above}`
              : undefined
          }
          onChange={(event) =>
            onChange({ needsToken: event.currentTarget.checked })
          }
        />
      </td>
      <td>
        <HTMLSelect
          minimal
          aria-label={`What ${name} may be sent`}
          value={policy}
          onChange={(event) => {
            const { value } = event.currentTarget;
            const picked = choices.find((one) => one.policy === value);
            if (picked !== undefined) onChange({ policy: picked.policy });
          }}
        >
          {choices.map(({ policy: id, words }) => (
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
      <td className="monitor-limits__remove">
        {onRemove !== undefined && (
          <Button
            size="small"
            variant="minimal"
            icon="cross"
            aria-label={`Remove the line of ${name}`}
            onClick={onRemove}
          />
        )}
      </td>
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
