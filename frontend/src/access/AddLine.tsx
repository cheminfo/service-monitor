import {
  Button,
  Menu,
  MenuDivider,
  MenuItem,
  PopoverNext,
} from '@blueprintjs/core';

import type { GuardedRoute } from '../types.ts';

import type { RowPlace } from './rowChange.ts';
import type { RuleDraft } from './ruleDraft.ts';
import { rowName } from './ruleDraft.ts';

/**
 * The routes a line may be added for, and the rule that has some already.
 */
export interface AddLineProps {
  draft: RuleDraft;
  /**
   * The routes the rules guard, and their parts.
   */
  guarded: readonly GuardedRoute[];
  /**
   * What the parts are, such as `algorithm`; null when no route has any.
   */
  partName: string | null;
  /**
   * The short name of a route.
   */
  nameOf: (route: string) => string;
  onAdd: (place: RowPlace) => void;
}

/**
 * A button that adds a line to a rule, for a route or for a part of one: a
 * menu of the routes, each with its parts under it. A route or a part that has
 * a line already is greyed.
 * @param props - See {@link AddLineProps}.
 * @returns The button, or nothing when no route is guarded.
 */
export function AddLine(props: AddLineProps) {
  const { draft, guarded, partName, nameOf, onAdd } = props;
  const partsOf = new Map<string, string[]>();
  for (const { route, part } of guarded) {
    const parts = partsOf.get(route) ?? [];
    if (part !== null) parts.push(part);
    partsOf.set(route, parts);
  }
  if (partsOf.size === 0) return null;
  const present = new Set<string>();
  for (const row of draft.routes) present.add(rowName(row));
  const item = (route: string, part: string | null, text: string) => (
    <MenuItem
      key={rowName({ route, part })}
      text={text}
      aria-label={rowName({ route: nameOf(route), part })}
      disabled={present.has(rowName({ route, part }))}
      onClick={() => onAdd({ route, part })}
    />
  );
  const entries = [];
  for (const [route, parts] of partsOf) {
    if (parts.length === 0) {
      entries.push(item(route, null, nameOf(route)));
      continue;
    }
    entries.push(
      <MenuDivider key={`${route} title`} title={nameOf(route)} />,
      item(route, null, `Any ${partName ?? 'part'}`),
    );
    for (const part of parts) entries.push(item(route, part, part));
  }
  return (
    <PopoverNext placement="bottom-start" content={<Menu>{entries}</Menu>}>
      <Button
        className="monitor-limits__add"
        size="small"
        variant="minimal"
        icon="add"
        text="Add a line"
      />
    </PopoverNext>
  );
}
