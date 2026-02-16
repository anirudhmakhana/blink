import type { ConnectionConfig } from "../types/config.js";

export type SupportedDialect = "postgres" | "sqlite";

export type TableColumn = {
  name: string;
  type: string;
  nullable: boolean;
};

export type TableSchema = {
  schema?: string;
  name: string;
  columns: TableColumn[];
  primaryKey: string[];
  foreignKeys: Array<{
    column: string;
    referencesTable: string;
    referencesColumn: string;
  }>;
};

export type SchemaSnapshot = {
  connectionName: string;
  dialect: SupportedDialect;
  capturedAt: string;
  tables: TableSchema[];
};

export type QueryExecutionOptions = {
  timeoutSeconds: number;
  maxRows: number;
};

export type QueryResult = {
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  durationMs: number;
  truncated: boolean;
};

export interface DbAdapter {
  testConnection(input: ConnectionConfig): Promise<void>;
  introspectSchema(connectionName: string): Promise<SchemaSnapshot>;
  executeReadOnly(sql: string, options: QueryExecutionOptions): Promise<QueryResult>;
  dialect(): SupportedDialect;
}

export type PromptInput = {
  system: string;
  user: string;
  context?: string;
};

export type PromptOutput = {
  content: string;
  raw?: unknown;
};

export interface LlmProvider {
  name: string;
  complete(input: PromptInput): Promise<PromptOutput>;
}
