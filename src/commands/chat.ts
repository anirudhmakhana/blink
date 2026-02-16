import prompts from "prompts";
import { loadOrCreateConfig } from "../lib/config-store.js";
import { addWidget, createDashboard, getDashboard, listDashboards } from "../lib/dashboard-store.js";
import { printHeader, printInfo, printWarning } from "../lib/console.js";
import { generateSqlWithLlm } from "../lib/llm-sql.js";
import { Logger } from "../lib/logger.js";
import { resolveBlinkPaths } from "../lib/paths.js";
import { enforceLimit, validateReadOnlySql } from "../lib/sql-safety.js";
import { executeSqliteQuery, formatSchemaForPrompt, formatSchemaSummary, getSqliteSchema } from "../lib/sqlite-runtime.js";
import { renderRows } from "../lib/table-render.js";
import type { ConnectionConfig } from "../types/config.js";

export type ChatOptions = {
  conn: string;
  timeout?: number;
  maxRows?: number;
  yes?: boolean;
};

type Turn = {
  question: string;
  sql: string;
};

export async function runChat(options: ChatOptions): Promise<void> {
  const paths = resolveBlinkPaths();
  const config = await loadOrCreateConfig(paths);
  const logger = new Logger(paths, config);

  const connection = config.connections[options.conn];
  if (!connection) {
    throw new Error(`Unknown connection '${options.conn}'. Run blink connect --list`);
  }

  if (connection.type !== "sqlite") {
    throw new Error("chat currently supports sqlite connections in this build.");
  }

  const schema = getSqliteSchema(connection.filePath);
  if (schema.length === 0) {
    printWarning("No tables found in this database.");
  }

  const history: Turn[] = [];
  const maxRows = options.maxRows ?? config.defaults.maxRows;
  const requireApproval = options.yes ? false : config.defaults.requireSqlApproval;

  printHeader(`blink chat (${options.conn})`);
  printInfo("Type questions in plain English. Commands: /help, /schema, /last, /exit");

  while (true) {
    const input = await promptInput();
    if (!input) {
      continue;
    }

    const trimmed = input.trim();
    if (!trimmed) {
      continue;
    }
    if (trimmed === "/exit") {
      printInfo("Exiting chat.");
      break;
    }
    if (trimmed === "/help") {
      printHelp();
      continue;
    }
    if (trimmed === "/dashboards") {
      const dashboards = await listDashboards(paths);
      printHeader("dashboards");
      if (dashboards.length === 0) {
        printInfo("No dashboards saved yet.");
      } else {
        for (const dashboard of dashboards) {
          printInfo(
            `- ${dashboard.id} | ${dashboard.title} | conn=${dashboard.connection} | widgets=${dashboard.widgetCount}`
          );
        }
      }
      continue;
    }
    if (trimmed === "/schema" || trimmed === "/schema show summary" || trimmed === "/tables list tables") {
      printHeader("schema");
      printInfo(formatSchemaSummary(schema));
      continue;
    }
    if (trimmed === "/last") {
      const last = history.at(-1);
      if (!last) {
        printInfo("No SQL has been run yet.");
      } else {
        printHeader("last sql");
        printInfo(last.sql);
      }
      continue;
    }
    if (trimmed.startsWith("/save ")) {
      const saveParts = trimmed.replace("/save", "").trim().split(/\s+/);
      const target = saveParts[0] ?? "";
      const vizArg = saveParts[1] ?? "";
      if (!target) {
        printWarning("Usage: /save <dashboard-id> [table|line|bar|kpi]");
        continue;
      }
      const validVizTypes = ["table", "line", "bar", "kpi"] as const;
      const vizType = validVizTypes.includes(vizArg as typeof validVizTypes[number])
        ? (vizArg as typeof validVizTypes[number])
        : "table";
      if (vizArg && !validVizTypes.includes(vizArg as typeof validVizTypes[number])) {
        printWarning(`Unknown vizType '${vizArg}', defaulting to table. Options: table|line|bar|kpi`);
      }
      const last = history.at(-1);
      if (!last) {
        printWarning("No query has been executed yet.");
        continue;
      }
      let dashboard = await getDashboard(paths, target);
      if (!dashboard) {
        dashboard = await createDashboard(paths, {
          id: target,
          title: target,
          connection: options.conn
        });
      }
      await addWidget(paths, dashboard.id, {
        title: last.question,
        question: last.question,
        sql: last.sql,
        vizType
      });
      printInfo(`Saved last query to dashboard '${dashboard.id}' as ${vizType}.`);
      continue;
    }

    try {
      const generated = await generateSqlWithLlm(config, {
        question: trimmed,
        schemaText: formatSchemaForPrompt(schema),
        history,
        dialect: "sqlite",
        maxRows
      });

      const validation = validateReadOnlySql(generated.sql);
      if (!validation.ok) {
        printWarning(validation.reason ?? "SQL failed safety validation.");
        await logger.warn("Generated SQL rejected by validator", {
          conn: options.conn,
          reason: validation.reason
        });
        continue;
      }

      const executableSql = enforceLimit(validation.sanitizedSql, maxRows);
      printHeader("sql");
      printInfo(executableSql);

      if (requireApproval) {
        const approved = await promptConfirm("Run this SQL?", true);
        if (!approved) {
          printInfo("Skipped.");
          continue;
        }
      }

      const result = executeSqliteQuery(connection.filePath, executableSql, maxRows);
      history.push({
        question: trimmed,
        sql: executableSql
      });

      printHeader("result");
      renderRows(result.rows);
      printInfo(
        `rows=${result.rowCount} durationMs=${result.durationMs}${result.truncated ? " truncated=true" : ""}`
      );
      if (generated.explanation) {
        printHeader("explanation");
        printInfo(generated.explanation);
      }
      if (generated.assumptions && generated.assumptions.length > 0) {
        printHeader("assumptions");
        for (const assumption of generated.assumptions) {
          printInfo(`- ${assumption}`);
        }
      }

      await logger.info("Query executed from chat", {
        conn: options.conn,
        question: trimmed,
        rowCount: result.rowCount,
        durationMs: result.durationMs
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      printWarning(message);
      await logger.error("Chat query failed", {
        conn: options.conn,
        error: message
      });
    }
  }
}

function printHelp(): void {
  printHeader("commands");
  printInfo("/help   show commands");
  printInfo("/schema or /schema show summary");
  printInfo("/tables list tables");
  printInfo("/dashboards list saved dashboards");
  printInfo("/save <dashboard-id> [table|line|bar|kpi]  save last query as widget");
  printInfo("/last   show last SQL");
  printInfo("/exit   quit");
}

async function promptInput(): Promise<string> {
  const response = await prompts(
    [
      {
        type: "text",
        name: "value",
        message: "blink>"
      }
    ],
    { onCancel: () => process.exit(0) }
  );
  return String(response.value ?? "");
}

async function promptConfirm(message: string, initial: boolean): Promise<boolean> {
  const response = await prompts(
    [
      {
        type: "confirm",
        name: "value",
        message,
        initial
      }
    ],
    { onCancel: () => process.exit(0) }
  );
  return Boolean(response.value);
}
