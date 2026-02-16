import prompts from "prompts";
import { ensureBlinkDirectories, loadOrCreateConfig, saveConfig } from "../lib/config-store.js";
import { printHeader, printInfo, printSuccess } from "../lib/console.js";
import { Logger } from "../lib/logger.js";
import { resolveBlinkPaths } from "../lib/paths.js";
import type {
  BlinkConfig,
  LocalProviderConfig,
  OpenAiProviderConfig,
  ProviderKind
} from "../types/config.js";

export type InitOptions = {
  provider?: ProviderKind;
  model?: string;
  apiKeyEnv?: string;
  endpoint?: string;
  nonInteractive?: boolean;
};

export async function runInit(options: InitOptions): Promise<void> {
  const paths = resolveBlinkPaths();
  await ensureBlinkDirectories(paths);
  const config = await loadOrCreateConfig(paths);
  const logger = new Logger(paths, config);

  const nextProviders = await resolveProviders(options, config);
  const nextConfig: BlinkConfig = {
    ...config,
    initializedAt: config.initializedAt ?? new Date().toISOString(),
    providers: nextProviders
  };

  await saveConfig(paths, nextConfig);
  await logger.info("Initialized blink config", {
    activeProvider: nextConfig.providers.active
  });

  printHeader("blink initialized");
  printSuccess(`config: ${paths.configFile}`);
  printSuccess(`active provider: ${nextConfig.providers.active}`);

  if (nextConfig.providers.active === "openai") {
    printInfo(
      `export ${nextConfig.providers.openai.apiKeyEnvVar}=<your-openai-api-key> before using ask/chat`
    );
  } else {
    printInfo(
      `start your local model server at ${nextConfig.providers.local.endpoint} before using ask/chat`
    );
  }
}

async function resolveProviders(
  options: InitOptions,
  config: BlinkConfig
): Promise<BlinkConfig["providers"]> {
  if (options.nonInteractive || options.provider) {
    return deriveProvidersFromFlags(options, config);
  }

  const answers = await prompts(
    [
      {
        type: "select",
        name: "provider",
        message: "Select LLM provider",
        choices: [
          { title: "OpenAI API", value: "openai" },
          { title: "Local LLM", value: "local" }
        ],
        initial: config.providers.active === "openai" ? 0 : 1
      }
    ],
    { onCancel: () => process.exit(1) }
  );

  const provider = answers.provider as ProviderKind;
  if (provider === "openai") {
    const openAiConfig = await promptOpenAiConfig(config.providers.openai);
    return {
      ...config.providers,
      active: "openai",
      openai: openAiConfig
    };
  }

  const localConfig = await promptLocalConfig(config.providers.local);
  return {
    ...config.providers,
    active: "local",
    local: localConfig
  };
}

function deriveProvidersFromFlags(options: InitOptions, config: BlinkConfig): BlinkConfig["providers"] {
  const provider = options.provider ?? config.providers.active;
  if (provider === "openai") {
    const nextOpenAi: OpenAiProviderConfig = {
      kind: "openai",
      model: options.model ?? config.providers.openai.model,
      apiKeyEnvVar: options.apiKeyEnv ?? config.providers.openai.apiKeyEnvVar,
      baseUrl: config.providers.openai.baseUrl
    };
    return {
      ...config.providers,
      active: "openai",
      openai: nextOpenAi
    };
  }

  const nextLocal: LocalProviderConfig = {
    ...config.providers.local,
    model: options.model ?? config.providers.local.model,
    endpoint: options.endpoint ?? config.providers.local.endpoint
  };
  return {
    ...config.providers,
    active: "local",
    local: nextLocal
  };
}

async function promptOpenAiConfig(existing: OpenAiProviderConfig): Promise<OpenAiProviderConfig> {
  const answers = await prompts(
    [
      {
        type: "text",
        name: "model",
        message: "OpenAI model",
        initial: existing.model
      },
      {
        type: "text",
        name: "apiKeyEnvVar",
        message: "Environment variable that stores your OpenAI API key",
        initial: existing.apiKeyEnvVar
      },
      {
        type: "text",
        name: "baseUrl",
        message: "OpenAI base URL",
        initial: existing.baseUrl ?? "https://api.openai.com/v1"
      }
    ],
    { onCancel: () => process.exit(1) }
  );

  return {
    kind: "openai",
    model: String(answers.model ?? existing.model),
    apiKeyEnvVar: String(answers.apiKeyEnvVar ?? existing.apiKeyEnvVar),
    baseUrl: String(answers.baseUrl ?? existing.baseUrl)
  };
}

async function promptLocalConfig(existing: LocalProviderConfig): Promise<LocalProviderConfig> {
  const providerAnswers = await prompts(
    [
      {
        type: "select",
        name: "engine",
        message: "Local LLM backend",
        choices: [
          { title: "Ollama", value: "ollama" },
          { title: "OpenAI-compatible server", value: "openai-compatible" }
        ],
        initial: existing.engine === "ollama" ? 0 : 1
      }
    ],
    { onCancel: () => process.exit(1) }
  );

  const engine = providerAnswers.engine as LocalProviderConfig["engine"];
  const defaultsByEngine: Record<LocalProviderConfig["engine"], string> = {
    ollama: "http://localhost:11434",
    "openai-compatible": "http://localhost:8000/v1"
  };

  const details = await prompts(
    [
      {
        type: "text",
        name: "model",
        message: "Local model name",
        initial: existing.model
      },
      {
        type: "text",
        name: "endpoint",
        message: "Local endpoint",
        initial: existing.endpoint || defaultsByEngine[engine]
      },
      {
        type: engine === "openai-compatible" ? "text" : null,
        name: "apiKeyEnvVar",
        message: "Optional API key env var name (for proxy servers)",
        initial: existing.apiKeyEnvVar ?? "LOCAL_LLM_API_KEY"
      }
    ],
    { onCancel: () => process.exit(1) }
  );

  return {
    kind: "local",
    engine,
    model: String(details.model ?? existing.model),
    endpoint: String(details.endpoint ?? defaultsByEngine[engine]),
    apiKeyEnvVar: details.apiKeyEnvVar ? String(details.apiKeyEnvVar) : undefined
  };
}
