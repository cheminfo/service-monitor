import type { ReactNode } from 'react';
import {
  formatBytes,
  formatInteger,
  formatRelativeTime,
} from 'react-cheminfo/core';

import type { DataUsage } from './types.ts';

const MAX_DATABASES = 8;

const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * What the data directory holds: its size, each SQLite database, and the
 * folders of its logs with the first day and the last write.
 * @param props - The directory.
 * @param props.data - What the server measured.
 * @param props.now - The instant the ages are measured from, in unix milliseconds.
 * @returns The figures.
 */
export function DataPanel(props: { data: DataUsage; now: number }) {
  const { data, now } = props;
  const { databases, files, logs, measuredAt, size } = data;
  const shown = databases.slice(0, MAX_DATABASES);
  let databasesSize = 0;
  for (const database of databases) databasesSize += database.size;
  let logsSize = 0;
  for (const log of logs) logsSize += log.size;

  return (
    <>
      <dl className="monitor-sizes">
        <Size
          label="Data folder"
          size={size}
          detail={`${filesOf(files)}, databases and logs included`}
        />
        <Size
          label="SQLite databases"
          size={databasesSize}
          detail={databases.length === 0 ? 'None' : undefined}
        >
          <ul className="monitor-sizes__files">
            {shown.map((database) => (
              <li key={database.path}>
                <span>{database.path}</span>
                <span>{formatBytes(database.size)}</span>
              </li>
            ))}
            {databases.length > shown.length && (
              <li>and {databases.length - shown.length} smaller</li>
            )}
          </ul>
        </Size>
        <Size
          label="Logs"
          size={logsSize}
          detail={logs.length === 0 ? 'No file in logs/' : undefined}
        >
          <ul className="monitor-sizes__files">
            {logs.map((log) => (
              <li key={log.folder}>
                <span>
                  logs/{log.folder}: {filesOf(log.files)} · first{' '}
                  {DAY.format(new Date(log.firstDay))} · last written{' '}
                  {formatRelativeTime(log.lastAt, { now })}
                </span>
                <span>{formatBytes(log.size)}</span>
              </li>
            ))}
          </ul>
        </Size>
      </dl>
      <p className="monitor-note">
        Measured {formatRelativeTime(measuredAt, { now })}.
      </p>
    </>
  );
}

/**
 * One size, with what it covers under it.
 * @param props - The size.
 * @param props.label - What is measured.
 * @param props.size - In bytes.
 * @param props.detail - The figures behind it.
 * @param props.children - What it is made of.
 * @returns The entry.
 */
function Size(props: {
  label: string;
  size: number;
  detail: string | undefined;
  children?: ReactNode;
}) {
  const { label, size, detail, children } = props;
  return (
    <div className="monitor-meter">
      <dt>
        {label}{' '}
        <span className="monitor-meter__share">{formatBytes(size)}</span>
      </dt>
      <dd>
        {detail !== undefined && (
          <span className="monitor-meter__detail">{detail}</span>
        )}
        {children}
      </dd>
    </div>
  );
}

function filesOf(count: number): string {
  return `${formatInteger(count)} ${count === 1 ? 'file' : 'files'}`;
}
