import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { ConnectionConfig } from "../types/config.js";

type ParsedPostgresUrl = {
  host: string;
  port: string;
  username?: string;
  password?: string;
  database: string;
  sslMode?: string;
};

export function resolvePostgresUrl(connection: Extract<ConnectionConfig, { type: "postgres" }>): string {
  if (connection.urlEnvVar) {
    const value = process.env[connection.urlEnvVar];
    if (value && value.trim().length > 0) {
      return value.trim();
    }
    if (!connection.url) {
      throw new Error(
        `Environment variable ${connection.urlEnvVar} is not set. Export it before using this connection.`
      );
    }
  }

  if (connection.url) {
    return connection.url;
  }

  throw new Error("Postgres connection is missing both urlEnvVar and url.");
}

export function parsePostgresUrl(urlValue: string): ParsedPostgresUrl {
  let parsed: URL;
  try {
    parsed = new URL(urlValue);
  } catch {
    throw new Error("Invalid Postgres URL format.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("Postgres URL must use postgres:// or postgresql://");
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!database) {
    throw new Error("Postgres URL must include a database name in the path.");
  }

  return {
    host: parsed.hostname,
    port: parsed.port || "5432",
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    database,
    sslMode: parsed.searchParams.get("sslmode") ?? undefined
  };
}

export async function testConnection(config: ConnectionConfig): Promise<void> {
  if (config.type === "sqlite") {
    await testSqliteConnection(config.filePath);
    return;
  }

  await testPostgresConnection(config);
}

export async function testSqliteConnection(filePath: string): Promise<void> {
  const { DatabaseSync } = await import("node:sqlite");
  const absolutePath = path.resolve(filePath);
  await mkdir(path.dirname(absolutePath), { recursive: true });

  let db: InstanceType<typeof DatabaseSync> | undefined;
  try {
    db = new DatabaseSync(absolutePath);
    db.prepare("SELECT 1 AS ok").get();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to open SQLite database at ${absolutePath}: ${message}`);
  } finally {
    db?.close();
  }
}

export async function testPostgresConnection(
  connection: Extract<ConnectionConfig, { type: "postgres" }>
): Promise<void> {
  const urlValue = resolvePostgresUrl(connection);
  const parsed = parsePostgresUrl(urlValue);

  const args = [
    "-h",
    parsed.host,
    "-p",
    parsed.port,
    "-d",
    parsed.database,
    "-tAc",
    "SELECT 1"
  ];

  if (parsed.username) {
    args.splice(6, 0, "-U", parsed.username);
  }

  const env = {
    ...process.env,
    PGCONNECT_TIMEOUT: "5",
    PGPASSWORD: parsed.password,
    PGSSLMODE: parsed.sslMode
  };

  const output = await runProcess("psql", args, env);
  if (output.code !== 0) {
    throw new Error(`Postgres connectivity test failed: ${output.stderr || output.stdout || "unknown error"}`);
  }

  if (output.stdout.trim() !== "1") {
    throw new Error(`Unexpected Postgres connectivity response: ${output.stdout.trim() || "<empty>"}`);
  }
}

export function summarizeConnection(config: ConnectionConfig): string {
  if (config.type === "sqlite") {
    return `${config.name} (sqlite) path=${path.resolve(config.filePath)}`;
  }

  if (config.urlEnvVar) {
    return `${config.name} (postgres) urlEnv=${config.urlEnvVar}`;
  }

  if (config.url) {
    const safe = redactPostgresUrl(config.url);
    return `${config.name} (postgres) directUrl=${safe}`;
  }

  return `${config.name} (postgres)`;
}

function redactPostgresUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.password) {
      parsed.password = "***";
    }
    return parsed.toString();
  } catch {
    return "[invalid-url]";
  }
}

function runProcess(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });

    child.on("error", (error) => {
      reject(
        new Error(
          `Failed to execute ${command}. Ensure it is installed and available in PATH. Cause: ${error.message}`
        )
      );
    });

    child.on("close", (code) => {
      resolve({
        code: code ?? 1,
        stdout,
        stderr
      });
    });
  });
}
