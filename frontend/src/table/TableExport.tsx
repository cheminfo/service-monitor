import { Button } from '@blueprintjs/core';
import { useState } from 'react';
import { DelimitedTextDialog } from 'react-cheminfo/ui';

import { messageOf } from '../requests/useLoaded.ts';

/**
 * A table as text: its heads, and its cells.
 */
export interface TableCells {
  header: string[];
  rows: string[][];
}

/**
 * What is exported, and how the file is named.
 */
export interface TableExportProps {
  /**
   * The name of the file, without its extension.
   */
  fileName: string;
  /**
   * The title of the dialog.
   */
  title: string;
  /**
   * Reads every row, when the export is asked for.
   */
  load: () => TableCells | Promise<TableCells>;
}

/**
 * A button that reads every row of a table, then offers them as CSV, or with
 * another separator, to copy or to save.
 * @param props - See {@link TableExportProps}.
 * @returns The button and its dialog.
 */
export function TableExport(props: TableExportProps) {
  const { fileName, title, load } = props;
  const [cells, setCells] = useState<TableCells>();
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>();
  const open = async () => {
    setIsLoading(true);
    setError(undefined);
    try {
      setCells(await load());
      setIsOpen(true);
    } catch (error_: unknown) {
      setError(messageOf(error_));
    } finally {
      setIsLoading(false);
    }
  };
  return (
    <>
      <Button
        size="small"
        variant="minimal"
        icon="export"
        text="Export"
        title="Copy every row that matches, or save them as CSV"
        loading={isLoading}
        onClick={() => void open()}
      />
      {error !== undefined && (
        <span role="alert">The rows were not read: {error}</span>
      )}
      {cells !== undefined && (
        <DelimitedTextDialog
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          title={title}
          fileName={fileName}
          defaultDelimiter="comma"
          header={cells.header}
          rows={cells.rows}
        />
      )}
    </>
  );
}
