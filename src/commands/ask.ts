import { printNotImplemented } from "./shared.js";

export type AskOptions = {
  conn?: string;
  format?: "table" | "json" | "csv";
  chart?: "auto" | "line" | "bar" | "none";
  yes?: boolean;
  timeout?: number;
  maxRows?: number;
};

export async function runAsk(_question: string, _options: AskOptions): Promise<void> {
  printNotImplemented("blink ask", "M4");
}
