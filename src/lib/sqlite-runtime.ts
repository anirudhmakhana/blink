import { createRequire } from "node:module";
import path from "node:path";

export type SqliteTableSchema = {
  table: string;
  columns: Array<{
    name: string;
    type: string;
    notNull: boolean;
    primaryKey: boolean;
  }>;
};

export type SqliteQueryResult = {
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  durationMs: number;
  truncated: boolean;
};

export function getSqliteSchema(filePath: string): SqliteTableSchema[] {
  const { DatabaseSync } = requireSqlite();
  const absolutePath = path.resolve(filePath);
  const db = new DatabaseSync(absolutePath, { open: true });
  try {
    const tables = db
      .prepare(
        `
        SELECT name
        FROM sqlite_master
        WHERE type = 'table'
          AND name NOT LIKE 'sqlite_%'
        ORDER BY name ASC
      `
      )
      .all() as Array<{ name: string }>;

    return tables.map((table) => {
      const columnRows = db
        .prepare(`PRAGMA table_info(${escapeSqliteIdentifier(table.name)})`)
        .all() as Array<{ name: string; type: string; notnull: number; pk: number }>;

      return {
        table: table.name,
        columns: columnRows.map((col) => ({
          name: col.name,
          type: col.type || "TEXT",
          notNull: col.notnull === 1,
          primaryKey: col.pk === 1
        }))
      };
    });
  } finally {
    db.close();
  }
}

export function executeSqliteQuery(filePath: string, sql: string, maxRows: number): SqliteQueryResult {
  const { DatabaseSync } = requireSqlite();
  const absolutePath = path.resolve(filePath);
  const db = new DatabaseSync(absolutePath, { open: true });
  try {
    const startedAt = Date.now();
    const rows = db.prepare(sql).all() as Array<Record<string, unknown>>;
    const durationMs = Date.now() - startedAt;

    const truncated = rows.length > maxRows;
    const finalRows = truncated ? rows.slice(0, maxRows) : rows;

    return {
      rows: finalRows,
      rowCount: finalRows.length,
      durationMs,
      truncated
    };
  } finally {
    db.close();
  }
}

export function formatSchemaForPrompt(schema: SqliteTableSchema[]): string {
  if (schema.length === 0) {
    return "No user tables found.";
  }
  return schema
    .map((table) => {
      const columns = table.columns
        .map((col) => `${col.name} ${col.type}${col.primaryKey ? " PRIMARY KEY" : ""}`)
        .join(", ");
      return `${table.table}: ${columns}`;
    })
    .join("\n");
}

export function formatSchemaSummary(schema: SqliteTableSchema[]): string {
  if (schema.length === 0) {
    return "No user tables found.";
  }
  return schema
    .map((table) => `- ${table.table}: ${table.columns.map((col) => col.name).join(", ")}`)
    .join("\n");
}

function escapeSqliteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, "\"\"")}"`;
}

function requireSqlite(): typeof import("node:sqlite") {
  const require = createRequire(import.meta.url);
  return require("node:sqlite") as typeof import("node:sqlite");
}
