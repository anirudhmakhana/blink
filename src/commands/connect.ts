import prompts from "prompts";
import { loadOrCreateConfig, saveConfig } from "../lib/config-store.js";
import { printHeader, printInfo, printSuccess, printWarning } from "../lib/console.js";
import { testConnection, summarizeConnection } from "../lib/connection-validation.js";
import { Logger } from "../lib/logger.js";
import { resolveBlinkPaths } from "../lib/paths.js";
import type { BlinkConfig, ConnectionConfig } from "../types/config.js";

export type ConnectOptions = {
  name?: string;
  type?: "postgres" | "sqlite";
  urlEnv?: string;
  url?: string;
  file?: string;
  list?: boolean;
  nonInteractive?: boolean;
  allowPlaintextSecret?: boolean;
};

export async function runConnect(options: ConnectOptions): Promise<void> {
  const paths = resolveBlinkPaths();
  const config = await loadOrCreateConfig(paths);
  const logger = new Logger(paths, config);

  if (options.list) {
    printConnections(config);
    return;
  }

  const connection = await resolveConnectionInput(config, options);
  await testConnection(connection);

  const nextConfig: BlinkConfig = {
    ...config,
    connections: {
      ...config.connections,
      [connection.name]: connection
    }
  };

  await saveConfig(paths, nextConfig);
  await logger.info("Saved database connection", {
    name: connection.name,
    type: connection.type
  });

  printHeader("connection saved");
  printSuccess(summarizeConnection(connection));

  if (connection.type === "postgres" && connection.url) {
    printWarning("Direct Postgres URL stored in config. Prefer env-var based secrets for production use.");
  }
}

function printConnections(config: BlinkConfig): void {
  const entries = Object.values(config.connections);
  if (entries.length === 0) {
    printInfo("No saved connections. Run `blink connect` to add one.");
    return;
  }

  printHeader("saved connections");
  for (const connection of entries) {
    printInfo(`- ${summarizeConnection(connection)}`);
  }
}

async function resolveConnectionInput(
  config: BlinkConfig,
  options: ConnectOptions
): Promise<ConnectionConfig> {
  if (options.nonInteractive) {
    return resolveNonInteractiveConnection(options);
  }

  const name = options.name ?? (await promptText("Connection name", "prod"));
  const type =
    options.type ??
    ((await promptSelect("Database type", [
      { title: "Postgres", value: "postgres" },
      { title: "SQLite", value: "sqlite" }
    ])) as "postgres" | "sqlite");

  if (config.connections[name]) {
    const overwrite = await promptConfirm(
      `Connection '${name}' exists. Overwrite it?`,
      false
    );
    if (!overwrite) {
      throw new Error("Connection save cancelled.");
    }
  }

  if (type === "sqlite") {
    const filePath =
      options.file ?? (await promptText("SQLite file path", "./demo/sqlite/blink_demo.sqlite"));
    return {
      name,
      type: "sqlite",
      filePath
    };
  }

  const method = options.url
    ? "direct"
    : options.urlEnv
      ? "env"
      : ((await promptSelect("Postgres auth method", [
          { title: "Use environment variable (recommended)", value: "env" },
          { title: "Store direct URL (discouraged)", value: "direct" }
        ])) as "env" | "direct");

  if (method === "env") {
    const urlEnvVar = options.urlEnv ?? (await promptText("Environment variable name", "DATABASE_URL"));
    return {
      name,
      type: "postgres",
      urlEnvVar
    };
  }

  const url =
    options.url ?? (await promptText("Postgres URL", "postgresql://user:password@localhost:5432/app"));
  const allow = await promptConfirm(
    "Store this URL in config (plaintext)? This is discouraged.",
    false
  );
  if (!allow) {
    throw new Error("Cancelled. Re-run and choose env var method instead.");
  }

  return {
    name,
    type: "postgres",
    url
  };
}

function resolveNonInteractiveConnection(options: ConnectOptions): ConnectionConfig {
  if (!options.name) {
    throw new Error("--name is required with --non-interactive.");
  }
  if (!options.type) {
    throw new Error("--type is required with --non-interactive.");
  }

  if (options.type === "sqlite") {
    if (!options.file) {
      throw new Error("--file is required for sqlite with --non-interactive.");
    }
    return {
      name: options.name,
      type: "sqlite",
      filePath: options.file
    };
  }

  if (options.urlEnv) {
    return {
      name: options.name,
      type: "postgres",
      urlEnvVar: options.urlEnv
    };
  }

  if (options.url) {
    if (!options.allowPlaintextSecret) {
      throw new Error(
        "Direct URL storage requires --allow-plaintext-secret in non-interactive mode."
      );
    }
    return {
      name: options.name,
      type: "postgres",
      url: options.url
    };
  }

  throw new Error("For postgres provide either --url-env <ENV_VAR> or --url <postgres_url>.");
}

async function promptText(message: string, initial?: string): Promise<string> {
  const response = await prompts(
    [
      {
        type: "text",
        name: "value",
        message,
        initial
      }
    ],
    { onCancel: () => process.exit(1) }
  );
  return String(response.value);
}

async function promptSelect(
  message: string,
  choices: Array<{ title: string; value: string }>
): Promise<string> {
  const response = await prompts(
    [
      {
        type: "select",
        name: "value",
        message,
        choices
      }
    ],
    { onCancel: () => process.exit(1) }
  );
  return String(response.value);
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
    { onCancel: () => process.exit(1) }
  );
  return Boolean(response.value);
}
