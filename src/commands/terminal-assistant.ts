import { spawn } from "node:child_process";
import path from "node:path";
import prompts from "prompts";
import { runChat } from "./chat.js";
import { runConnect } from "./connect.js";
import { runDashboardList, runDashboardServe } from "./dashboard.js";
import { runInit } from "./init.js";
import { loadOrCreateConfig } from "../lib/config-store.js";
import { printHeader, printInfo, printWarning } from "../lib/console.js";
import { resolveBlinkPaths } from "../lib/paths.js";
import type { BlinkConfig } from "../types/config.js";

type AssistantIntent =
  | { type: "help" }
  | { type: "exit" }
  | { type: "init" }
  | { type: "seedDemo" }
  | { type: "listConnections" }
  | { type: "listDashboards" }
  | { type: "serveDashboard"; port?: number }
  | { type: "connect"; dbType?: "sqlite" | "postgres"; name?: string; filePath?: string }
  | { type: "startChat"; conn?: string }
  | { type: "unknown"; raw: string };

export async function runTerminalAssistant(): Promise<void> {
  const paths = resolveBlinkPaths();
  const initialConfig = await loadOrCreateConfig(paths);

  printHeader("blink");
  printInfo("Terminal copilot mode. Describe what you want to do.");
  printInfo("Examples: 'seed demo sqlite', 'connect demo sqlite', 'start chat with demo-sqlite'");
  printInfo("Type 'exit' to quit.");

  try {
    await maybeRunGuidedSetup(initialConfig);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    printWarning(message);
  }

  while (true) {
    const input = await promptInput("blink>");
    const intent = await resolveIntent(input);

    if (intent.type === "exit") {
      printInfo("Exiting.");
      return;
    }

    try {
      if (intent.type === "help") {
        printHelp();
        continue;
      }

      if (intent.type === "init") {
        await runInit({});
        continue;
      }

      if (intent.type === "seedDemo") {
        await runDemoSeed();
        continue;
      }

      if (intent.type === "listConnections") {
        await runConnect({ list: true });
        continue;
      }

      if (intent.type === "listDashboards") {
        await runDashboardList();
        continue;
      }

      if (intent.type === "serveDashboard") {
        await runDashboardServe({ port: intent.port });
        continue;
      }

      if (intent.type === "connect") {
        await runConnectFromIntent(intent);
        continue;
      }

      if (intent.type === "startChat") {
        const conn = await resolveConnectionForChat(intent.conn);
        await runChat({ conn });
        continue;
      }

      printWarning(`I couldn't map that request yet: "${intent.raw}"`);
      printInfo(
        "Try: 'help', 'seed demo sqlite', 'connect sqlite', 'list connections', 'list dashboards', 'open dashboard server', 'start chat'"
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      printWarning(message);
    }
  }
}

async function resolveIntent(raw: string): Promise<AssistantIntent> {
  const fromRules = parseIntent(raw);
  if (fromRules.type !== "unknown") {
    return fromRules;
  }

  const paths = resolveBlinkPaths();
  const config = await loadOrCreateConfig(paths);
  const fromLlm = await parseIntentWithLlm(raw, config);
  return fromLlm ?? fromRules;
}

export function parseIntent(raw: string): AssistantIntent {
  const input = raw.trim();
  const lower = input.toLowerCase();

  if (!input) return { type: "help" };
  if (lower === "exit" || lower === "quit") return { type: "exit" };
  if (lower === "help" || lower === "/help") return { type: "help" };

  if (/\b(init|initialize|setup blink)\b/.test(lower)) {
    return { type: "init" };
  }

  if (/\b(seed|setup)\b/.test(lower) && /\b(demo|sqlite)\b/.test(lower)) {
    return { type: "seedDemo" };
  }

  if (/\b(list|show)\b/.test(lower) && /\b(connection|connections)\b/.test(lower)) {
    return { type: "listConnections" };
  }

  if (/\b(list|show)\b/.test(lower) && /\b(dashboard|dashboards)\b/.test(lower)) {
    return { type: "listDashboards" };
  }

  if (/\b(open|start|serve|launch)\b/.test(lower) && /\b(dashboard|dashboards)\b/.test(lower)) {
    const portMatch = lower.match(/\bport\s+(\d{2,5})\b/);
    const port = portMatch?.[1] ? Number.parseInt(portMatch[1], 10) : undefined;
    return { type: "serveDashboard", port };
  }

  if (
    /\bchat\b/.test(lower) ||
    (/\bask\b/.test(lower) && /\b(question|query|queries)\b/.test(lower)) ||
    /\b(analy[sz]e|explore)\b/.test(lower)
  ) {
    return { type: "startChat", conn: extractConnectionName(input) };
  }

  if (/\bconnect\b/.test(lower)) {
    const dbType = /\bsqlite\b/.test(lower) ? "sqlite" : /\bpostgres\b/.test(lower) ? "postgres" : undefined;
    return {
      type: "connect",
      dbType,
      name: extractConnectionName(input),
      filePath: extractSqlitePath(input)
    };
  }

  return { type: "unknown", raw: input };
}

async function runConnectFromIntent(intent: Extract<AssistantIntent, { type: "connect" }>): Promise<void> {
  if (intent.dbType === "sqlite") {
    const name = intent.name ?? (await promptInput("Connection name", "demo-sqlite"));
    const filePath =
      intent.filePath ?? (await promptInput("SQLite file path", "./demo/sqlite/blink_demo.sqlite"));
    await runConnect({
      nonInteractive: true,
      name,
      type: "sqlite",
      file: filePath
    });
    return;
  }

  if (intent.dbType === "postgres") {
    const name = intent.name ?? (await promptInput("Connection name", "prod"));
    const urlEnv = await promptInput("Postgres URL env var", "DATABASE_URL");
    await runConnect({
      nonInteractive: true,
      name,
      type: "postgres",
      urlEnv
    });
    return;
  }

  await runConnect({});
}

async function resolveConnectionForChat(preferred?: string): Promise<string> {
  if (preferred) {
    return preferred;
  }

  const paths = resolveBlinkPaths();
  const config = await loadOrCreateConfig(paths);
  const names = Object.keys(config.connections);
  if (names.length === 0) {
    throw new Error("No connections found. Connect a database first.");
  }
  if (names.length === 1) {
    return names[0]!;
  }

  const selected = await prompts(
    [
      {
        type: "select",
        name: "conn",
        message: "Select connection for chat",
        choices: names.map((name) => ({ title: name, value: name }))
      }
    ],
    { onCancel: () => process.exit(0) }
  );
  return String(selected.conn);
}

async function runDemoSeed(): Promise<void> {
  const scriptPath = path.resolve(process.cwd(), "scripts", "seed-sqlite-demo.js");
  await runProcess(process.execPath, [scriptPath]);
}

function runProcess(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit"
    });
    child.on("error", (error) => {
      reject(error);
    });
    child.on("close", (code) => {
      if ((code ?? 1) !== 0) {
        reject(new Error(`Command failed (${command} ${args.join(" ")})`));
        return;
      }
      resolve();
    });
  });
}

async function promptInput(message: string, initial?: string): Promise<string> {
  const response = await prompts(
    [
      {
        type: "text",
        name: "value",
        message,
        initial
      }
    ],
    { onCancel: () => process.exit(0) }
  );
  return String(response.value ?? "").trim();
}

function printHelp(): void {
  printHeader("assistant actions");
  printInfo("- init blink");
  printInfo("- seed demo sqlite");
  printInfo("- connect sqlite (and optional name/path)");
  printInfo("- list connections");
  printInfo("- list dashboards");
  printInfo("- open dashboard server");
  printInfo("- start chat [with <connection>]");
}

function extractConnectionName(input: string): string | undefined {
  const explicit = input.match(/\b(?:with|using|name|named|as|on|for)\s+([a-zA-Z0-9_-]+)/i);
  if (explicit?.[1]) {
    return explicit[1];
  }

  // Support phrasing like "chat demo-sqlite"
  const trailing = input.match(/\bchat\s+([a-zA-Z0-9_-]+)\b/i);
  return trailing?.[1];
}

function extractSqlitePath(input: string): string | undefined {
  const match = input.match(/((?:\.{1,2}\/|\/)[^\s]+\.sqlite)\b/i);
  return match?.[1];
}

async function maybeRunGuidedSetup(config: BlinkConfig): Promise<void> {
  const hasConnections = Object.keys(config.connections).length > 0;
  if (hasConnections) {
    return;
  }

  const confirm = await prompts(
    [
      {
        type: "confirm",
        name: "value",
        message: "No connections found. Start guided setup?",
        initial: true
      }
    ],
    { onCancel: () => process.exit(0) }
  );
  if (!confirm.value) {
    return;
  }

  const setupChoice = await prompts(
    [
      {
        type: "select",
        name: "choice",
        message: "Choose setup path",
        choices: [
          { title: "Demo SQLite (recommended)", value: "demo-sqlite" },
          { title: "Connect existing SQLite file", value: "connect-sqlite" },
          { title: "Connect Postgres via env var", value: "connect-postgres" },
          { title: "Skip for now", value: "skip" }
        ]
      }
    ],
    { onCancel: () => process.exit(0) }
  );

  const choice = String(setupChoice.choice);
  if (choice === "skip") {
    return;
  }

  let connectedName: string | undefined;
  if (choice === "demo-sqlite") {
    await runDemoSeed();
    connectedName = "demo-sqlite";
    await runConnect({
      nonInteractive: true,
      name: connectedName,
      type: "sqlite",
      file: "./demo/sqlite/blink_demo.sqlite"
    });
  }

  if (choice === "connect-sqlite") {
    connectedName = await promptInput("Connection name", "local-sqlite");
    const filePath = await promptInput("SQLite file path", "./demo/sqlite/blink_demo.sqlite");
    await runConnect({
      nonInteractive: true,
      name: connectedName,
      type: "sqlite",
      file: filePath
    });
  }

  if (choice === "connect-postgres") {
    connectedName = await promptInput("Connection name", "prod");
    const urlEnv = await promptInput("Postgres URL env var", "DATABASE_URL");
    await runConnect({
      nonInteractive: true,
      name: connectedName,
      type: "postgres",
      urlEnv
    });
  }

  if (connectedName) {
    const shouldChat = await prompts(
      [
        {
          type: "confirm",
          name: "value",
          message: `Start chat with ${connectedName} now?`,
          initial: true
        }
      ],
      { onCancel: () => process.exit(0) }
    );
    if (shouldChat.value) {
      try {
        await runChat({ conn: connectedName });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        printWarning(message);
      }
    }
  }
}

async function parseIntentWithLlm(raw: string, config: BlinkConfig): Promise<AssistantIntent | null> {
  try {
    const prompt = [
      "Map this user message to one assistant intent.",
      "Return ONLY JSON with shape:",
      '{ "type": "help|exit|init|seedDemo|listConnections|listDashboards|serveDashboard|connect|startChat|unknown", "dbType": "sqlite|postgres", "name": "<optional>", "conn": "<optional>", "filePath": "<optional>", "port": 7357 }',
      "Do not invent paths. Keep fields empty when unknown.",
      "",
      `User message: ${raw}`
    ].join("\n");

    let content = "";
    if (config.providers.active === "openai") {
      const apiKey = process.env[config.providers.openai.apiKeyEnvVar];
      if (!apiKey) {
        return null;
      }
      content = await callOpenAiCompatible({
        endpoint: `${(config.providers.openai.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`,
        model: config.providers.openai.model,
        apiKey,
        prompt
      });
    } else if (config.providers.local.engine === "ollama") {
      content = await callOllama({
        endpoint: `${config.providers.local.endpoint.replace(/\/$/, "")}/api/generate`,
        model: config.providers.local.model,
        prompt
      });
    } else {
      const apiKey = config.providers.local.apiKeyEnvVar
        ? process.env[config.providers.local.apiKeyEnvVar]
        : undefined;
      content = await callOpenAiCompatible({
        endpoint: `${config.providers.local.endpoint.replace(/\/$/, "")}/chat/completions`,
        model: config.providers.local.model,
        apiKey,
        prompt
      });
    }

    const jsonText = extractJsonObject(content);
    const parsed = JSON.parse(jsonText) as {
      type?: string;
      dbType?: string;
      name?: string;
      conn?: string;
      filePath?: string;
      port?: number;
    };

    if (!parsed.type) {
      return null;
    }
    if (parsed.type === "connect") {
      return {
        type: "connect",
        dbType: parsed.dbType === "sqlite" || parsed.dbType === "postgres" ? parsed.dbType : undefined,
        name: parsed.name,
        filePath: parsed.filePath
      };
    }
    if (parsed.type === "startChat") {
      return {
        type: "startChat",
        conn: parsed.conn ?? parsed.name
      };
    }
    if (parsed.type === "help" || parsed.type === "exit" || parsed.type === "init" || parsed.type === "seedDemo" || parsed.type === "listConnections") {
      return { type: parsed.type };
    }
    if (parsed.type === "listDashboards") {
      return { type: "listDashboards" };
    }
    if (parsed.type === "serveDashboard") {
      return {
        type: "serveDashboard",
        port: typeof parsed.port === "number" ? parsed.port : undefined
      };
    }
    return { type: "unknown", raw };
  } catch {
    return null;
  }
}

async function callOpenAiCompatible(params: {
  endpoint: string;
  model: string;
  apiKey?: string;
  prompt: string;
}): Promise<string> {
  const headers: Record<string, string> = {
    "content-type": "application/json"
  };
  if (params.apiKey) {
    headers.authorization = `Bearer ${params.apiKey}`;
  }

  const response = await fetch(params.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: params.model,
      temperature: 0,
      messages: [
        { role: "system", content: "You are an intent classifier. Return strict JSON only." },
        { role: "user", content: params.prompt }
      ]
    })
  });

  if (!response.ok) {
    return "";
  }
  const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? "";
}

async function callOllama(params: {
  endpoint: string;
  model: string;
  prompt: string;
}): Promise<string> {
  const response = await fetch(params.endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: params.model,
      prompt: params.prompt,
      stream: false
    })
  });

  if (!response.ok) {
    return "";
  }
  const json = (await response.json()) as { response?: string };
  return json.response ?? "";
}

function extractJsonObject(input: string): string {
  const trimmed = input.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1] ? fencedMatch[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  if (start < 0) {
    throw new Error("No JSON object found.");
  }
  let depth = 0;
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return candidate.slice(start, i + 1);
      }
    }
  }
  throw new Error("Unclosed JSON object.");
}
