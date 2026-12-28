/**
 * One column of a table, a virtual table or a view.
 */
export interface SchemaColumn {
  name: string;
  /** The declared type, empty for the column of a view or a virtual table. */
  type: string;
  primaryKey: boolean;
  notNull: boolean;
  unique: boolean;
  /**
   * The table a foreign key points at. A composite foreign key is read on its
   * first column.
   * @default undefined
   */
  references?: string;
  /**
   * The column of a table in another database file it holds values of, which
   * no foreign key can enforce: SQLite has none across files. `parseSchema`
   * never sets it, the host does, on the columns it knows.
   * @default undefined
   */
  refersTo?: SchemaReference;
}

/**
 * A column of a table in another database file.
 */
export interface SchemaReference {
  /** The alias that file is attached under. */
  database: string;
  table: string;
  column: string;
}

/**
 * A table, a virtual table or a view, with what is declared on it.
 */
export interface SchemaTable {
  name: string;
  kind: 'table' | 'view' | 'virtual';
  /**
   * `STRICT`, `WITHOUT ROWID`, or the module of a virtual table: `USING fts5`.
   */
  options: string[];
  columns: SchemaColumn[];
  /** Each index on it, written as `name (columns)`. */
  indexes: string[];
  /**
   * For a view, the table it reads.
   * @default undefined
   */
  from?: string;
}

/**
 * What a schema declares.
 */
export interface Schema {
  tables: SchemaTable[];
  /** Each trigger, written as `name: table`. */
  triggers: string[];
}
