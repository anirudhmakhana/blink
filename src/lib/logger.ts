import { appendFile } from "node:fs/promises";
import type { BlinkConfig } from "../types/config.js";
import type { BlinkPaths } from "./paths.js";

type LogLevel = "debug" | "info" | "warn" | "error";

function redact(input: string): string {
  return input
    .replace(/sk-[a-zA-Z0-9]{20,}/g, "[REDACTED]")
    .replace(/(api[-_ ]?key["'=:\s]+)([^\s"']+)/gi, "$1[REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/[^:\s]+:)([^@\s]+)(@)/gi, "$1[REDACTED]$3");
}

export class Logger {
  constructor(
    private readonly paths: BlinkPaths,
    private readonly config: Pick<BlinkConfig, "logging">
  ) {}

  async debug(message: string, context?: Record<string, unknown>): Promise<void> {
    await this.write("debug", message, context);
  }

  async info(message: string, context?: Record<string, unknown>): Promise<void> {
    await this.write("info", message, context);
  }

  async warn(message: string, context?: Record<string, unknown>): Promise<void> {
    await this.write("warn", message, context);
  }

  async error(message: string, context?: Record<string, unknown>): Promise<void> {
    await this.write("error", message, context);
  }

  private async write(level: LogLevel, message: string, context?: Record<string, unknown>): Promise<void> {
    if (!this.config.logging.enabled) {
      return;
    }

    const rawContext = context ? ` ${JSON.stringify(context)}` : "";
    const rawLine = `${new Date().toISOString()} [${level.toUpperCase()}] ${message}${rawContext}`;
    const safeLine = this.config.logging.redaction ? redact(rawLine) : rawLine;

    await appendFile(this.paths.logFile, `${safeLine}\n`, "utf8");
  }
}
