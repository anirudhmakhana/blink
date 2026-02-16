import type { BlinkConfig } from "../types/config.js";
import { z } from "zod";

const sqlResponseSchema = z.object({
  sql: z.string().min(1),
  explanation: z.string().min(1).optional(),
  assumptions: z
    .union([z.array(z.string()), z.string(), z.null(), z.undefined()])
    .optional()
    .transform((value) => {
      if (Array.isArray(value)) {
        return value;
      }
      if (typeof value === "string" && value.trim().length > 0) {
        return [value.trim()];
      }
      return [];
    })
});

export type SqlGenerationInput = {
  question: string;
  schemaText: string;
  history: Array<{ question: string; sql: string }>;
  dialect: "sqlite" | "postgres";
  maxRows: number;
};

export type SqlGenerationOutput = z.infer<typeof sqlResponseSchema>;

export async function generateSqlWithLlm(
  config: BlinkConfig,
  input: SqlGenerationInput
): Promise<SqlGenerationOutput> {
  const prompt = buildPrompt(input);
  const active = config.providers.active;
  if (active === "openai") {
    const apiKey = process.env[config.providers.openai.apiKeyEnvVar];
    if (!apiKey) {
      throw new Error(
        `Missing ${config.providers.openai.apiKeyEnvVar}. Export it before using chat/ask.`
      );
    }

    const baseUrl = config.providers.openai.baseUrl ?? "https://api.openai.com/v1";
    const responseText = await callOpenAiCompatible({
      endpoint: `${baseUrl.replace(/\/$/, "")}/chat/completions`,
      model: config.providers.openai.model,
      apiKey,
      prompt
    });
    return parseSqlResponse(responseText);
  }

  if (config.providers.local.engine === "ollama") {
    const responseText = await callOllama({
      endpoint: `${config.providers.local.endpoint.replace(/\/$/, "")}/api/generate`,
      model: config.providers.local.model,
      prompt
    });
    return parseSqlResponse(responseText);
  }

  const localApiKey = config.providers.local.apiKeyEnvVar
    ? process.env[config.providers.local.apiKeyEnvVar]
    : undefined;
  const responseText = await callOpenAiCompatible({
    endpoint: `${config.providers.local.endpoint.replace(/\/$/, "")}/chat/completions`,
    model: config.providers.local.model,
    apiKey: localApiKey,
    prompt
  });
  return parseSqlResponse(responseText);
}

function buildPrompt(input: SqlGenerationInput): string {
  const historyText =
    input.history.length === 0
      ? "No prior context."
      : input.history
          .slice(-4)
          .map((turn, idx) => `Q${idx + 1}: ${turn.question}\nSQL${idx + 1}: ${turn.sql}`)
          .join("\n\n");

  return [
    "Generate SQL for a terminal analytics copilot.",
    "Return ONLY a JSON object with keys: sql, explanation, assumptions.",
    `Dialect: ${input.dialect}`,
    "Rules:",
    "- read-only query only",
    "- use explicit columns (avoid select *)",
    `- include LIMIT <= ${input.maxRows} for raw row outputs`,
    "- if question is ambiguous, make best effort and state assumptions",
    "",
    "Schema:",
    input.schemaText,
    "",
    "Conversation context:",
    historyText,
    "",
    `Question: ${input.question}`
  ].join("\n");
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
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content: "You are a careful SQL analyst that outputs strict JSON."
        },
        {
          role: "user",
          content: params.prompt
        }
      ]
    })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`LLM request failed (${response.status}): ${body}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("LLM response did not include message content.");
  }
  return content;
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
    const body = await response.text();
    throw new Error(`Ollama request failed (${response.status}): ${body}`);
  }

  const json = (await response.json()) as { response?: string };
  if (!json.response) {
    throw new Error("Ollama response is missing response text.");
  }
  return json.response;
}

function parseSqlResponse(raw: string): SqlGenerationOutput {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1] ? fencedMatch[1].trim() : trimmed;
  const jsonText = extractJsonObject(candidate);
  const parsed = JSON.parse(jsonText) as unknown;
  return sqlResponseSchema.parse(parsed);
}

function extractJsonObject(input: string): string {
  const start = input.indexOf("{");
  if (start < 0) {
    throw new Error("LLM response did not contain JSON object.");
  }
  let depth = 0;
  for (let i = start; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return input.slice(start, i + 1);
      }
    }
  }
  throw new Error("Unable to parse JSON object from LLM response.");
}
