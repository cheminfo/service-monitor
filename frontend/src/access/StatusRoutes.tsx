import { HTMLTable, Icon, Tag } from '@blueprintjs/core';

import { capitalize } from '../jobs/jobWords.ts';
import type { AccessStatusRoute } from '../types.ts';

import { NEEDS_TOKEN, POLICY_TAGS, usageWords } from './accessWords.ts';

/**
 * What an address may send on each route, as its status shows it.
 * @param props - The routes.
 * @param props.routes - Each route, and each part the rules treat apart.
 * @param props.partName - What the parts are, such as `algorithm`; null when no route has any.
 * @returns The table.
 */
export function StatusRoutes(props: {
  routes: readonly AccessStatusRoute[];
  partName: string | null;
}) {
  const { routes, partName } = props;
  return (
    <HTMLTable compact className="monitor-table">
      <thead>
        <tr>
          <th>Route</th>
          {partName !== null && <th>{capitalize(partName)}</th>}
          <th>Access</th>
          <th>Used now</th>
        </tr>
      </thead>
      <tbody>
        {routes.map(({ route, part, verdict, needsToken, byToken, usage }) => {
          const tag =
            verdict === 'block' && needsToken && !byToken
              ? NEEDS_TOKEN
              : POLICY_TAGS[verdict];
          return (
            <tr
              key={`${route} ${part ?? ''}`}
              data-testid="monitor-status-route"
            >
              <td>
                <code>{route}</code>
              </td>
              {partName !== null && (
                <td>{part ?? <span className="monitor-faint">any</span>}</td>
              )}
              <td className="monitor-nowrap">
                <Tag minimal intent={tag.intent}>
                  {tag.text}
                </Tag>
                {byToken && (
                  <span className="monitor-faint">
                    {' '}
                    <Icon icon="key" size={12} /> by your token
                  </span>
                )}
              </td>
              <td className="monitor-nowrap">{usageWords(usage)}</td>
            </tr>
          );
        })}
      </tbody>
    </HTMLTable>
  );
}
