import { Command, InvalidArgumentError } from "commander";
import { runAsk } from "./commands/ask.js";
import { runChat } from "./commands/chat.js";
import { runConnect } from "./commands/connect.js";
import { runDashboardList, runDashboardServe } from "./commands/dashboard.js";
import { runInit } from "./commands/init.js";
import { runSchema } from "./commands/schema.js";
import { runSessionsDelete, runSessionsList, runSessionsResume } from "./commands/sessions.js";
import { runTerminalAssistant } from "./commands/terminal-assistant.js";

export function buildCli(): Command {
  const program = new Command();

  program.name("blink").description("Local-first terminal analytics copilot").version("0.1.0");

  program
    .command("init")
    .description("Initialize blink config and local runtime directories")
    .option("--provider <provider>", "LLM provider: openai|local", parseProvider)
    .option("--model <model>", "LLM model name")
    .option("--api-key-env <name>", "Environment variable name for API key")
    .option("--endpoint <url>", "Provider endpoint override")
    .option("--non-interactive", "Disable interactive prompts")
    .action(async (options) => {
      await runInit({
        provider: options.provider,
        model: options.model,
        apiKeyEnv: options.apiKeyEnv,
        endpoint: options.endpoint,
        nonInteractive: options.nonInteractive
      });
    });

  program
    .command("connect")
    .description("Create or update a database connection")
    .option("--name <name>", "Connection name")
    .option("--type <type>", "Database type: postgres|sqlite", parseDbType)
    .option("--url-env <name>", "Env var containing Postgres URL")
    .option("--url <postgresUrl>", "Direct Postgres URL (discouraged)")
    .option("--file <path>", "SQLite database file path")
    .option("--list", "List saved connections")
    .option("--non-interactive", "Disable interactive prompts")
    .option(
      "--allow-plaintext-secret",
      "Required for --non-interactive when storing direct Postgres URL"
    )
    .action(runConnect);

  program
    .command("schema")
    .description("Inspect or refresh schema cache")
    .option("--conn <name>", "Connection name")
    .option("--refresh", "Refresh schema cache")
    .option("--summary", "Show business-friendly summary")
    .option("--include-row-counts", "Include row counts in summary (potentially expensive)")
    .action(runSchema);

  program
    .command("chat")
    .description("Start interactive analytics chat mode")
    .requiredOption("--conn <name>", "Connection name")
    .option("--timeout <seconds>", "Query timeout in seconds", parsePositiveInt)
    .option("--max-rows <n>", "Maximum rows returned", parsePositiveInt)
    .option("--yes", "Auto-approve SQL before execution")
    .action(runChat);

  program
    .command("ask")
    .description("Ask one question and exit")
    .argument("<question>", "Question in plain English")
    .requiredOption("--conn <name>", "Connection name")
    .option("--format <format>", "Output format: table|json|csv", "table")
    .option("--chart <chart>", "Chart mode: auto|line|bar|none", "auto")
    .option("--yes", "Auto-approve SQL before execution")
    .option("--timeout <seconds>", "Query timeout in seconds", parsePositiveInt)
    .option("--max-rows <n>", "Maximum rows returned", parsePositiveInt)
    .action(runAsk);

  const sessions = program.command("sessions").description("Manage saved chat sessions");
  sessions.command("list").description("List local sessions").action(runSessionsList);
  sessions.command("resume <id>").description("Resume a session by id").action(runSessionsResume);
  sessions.command("delete <id>").description("Delete a session by id").action(runSessionsDelete);

  const dashboard = program.command("dashboard").description("Manage local dashboards");
  dashboard.command("list").description("List saved dashboards").action(runDashboardList);
  dashboard
    .command("serve")
    .description("Start local dashboard server")
    .option("--port <port>", "Local server port", parsePositiveInt)
    .action(runDashboardServe);

  return program;
}

export async function runCli(argv = process.argv): Promise<void> {
  if (argv.length <= 2) {
    await runTerminalAssistant();
    return;
  }
  const program = buildCli();
  await program.parseAsync(argv);
}

function parseProvider(value: string): "openai" | "local" {
  if (value === "openai" || value === "local") {
    return value;
  }
  throw new InvalidArgumentError("provider must be one of: openai, local");
}

function parsePositiveInt(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new InvalidArgumentError("value must be a positive integer");
  }
  return parsed;
}

function parseDbType(value: string): "postgres" | "sqlite" {
  if (value === "postgres" || value === "sqlite") {
    return value;
  }
  throw new InvalidArgumentError("database type must be one of: postgres, sqlite");
}
