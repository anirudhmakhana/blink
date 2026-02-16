import { z } from "zod";

export const providerKindSchema = z.enum(["openai", "local"]);

export const openAiProviderConfigSchema = z.object({
  kind: z.literal("openai"),
  model: z.string().min(1),
  apiKeyEnvVar: z.string().min(1),
  baseUrl: z.string().url().optional()
});

export const localProviderConfigSchema = z.object({
  kind: z.literal("local"),
  engine: z.enum(["ollama", "openai-compatible"]),
  model: z.string().min(1),
  endpoint: z.url(),
  apiKeyEnvVar: z.string().min(1).optional()
});

export const postgresConnectionSchema = z.object({
  name: z.string().min(1),
  type: z.literal("postgres"),
  urlEnvVar: z.string().min(1).optional(),
  url: z.string().url().optional()
}).superRefine((value, ctx) => {
  if (!value.urlEnvVar && !value.url) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "postgres connection requires either urlEnvVar or url"
    });
  }
});

export const sqliteConnectionSchema = z.object({
  name: z.string().min(1),
  type: z.literal("sqlite"),
  filePath: z.string().min(1)
});

export const connectionConfigSchema = z.discriminatedUnion("type", [
  postgresConnectionSchema,
  sqliteConnectionSchema
]);

export const blinkConfigSchema = z.object({
  version: z.literal(1),
  initializedAt: z.string().datetime().optional(),
  providers: z.object({
    active: providerKindSchema,
    openai: openAiProviderConfigSchema,
    local: localProviderConfigSchema
  }),
  connections: z.record(z.string(), connectionConfigSchema).default({}),
  logging: z.object({
    enabled: z.boolean().default(true),
    redaction: z.boolean().default(true)
  }),
  defaults: z.object({
    timeoutSeconds: z.number().int().positive().default(30),
    maxRows: z.number().int().positive().default(5000),
    requireSqlApproval: z.boolean().default(true)
  })
});

export type ProviderKind = z.infer<typeof providerKindSchema>;
export type OpenAiProviderConfig = z.infer<typeof openAiProviderConfigSchema>;
export type LocalProviderConfig = z.infer<typeof localProviderConfigSchema>;
export type ConnectionConfig = z.infer<typeof connectionConfigSchema>;
export type BlinkConfig = z.infer<typeof blinkConfigSchema>;

export function createDefaultConfig(): BlinkConfig {
  return {
    version: 1,
    providers: {
      active: "openai",
      openai: {
        kind: "openai",
        model: "gpt-4.1-mini",
        apiKeyEnvVar: "OPENAI_API_KEY",
        baseUrl: "https://api.openai.com/v1"
      },
      local: {
        kind: "local",
        engine: "ollama",
        model: "llama3.1:8b",
        endpoint: "http://localhost:11434"
      }
    },
    connections: {},
    logging: {
      enabled: true,
      redaction: true
    },
    defaults: {
      timeoutSeconds: 30,
      maxRows: 5000,
      requireSqlApproval: true
    }
  };
}
