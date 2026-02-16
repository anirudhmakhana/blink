import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import type { BlinkConfig } from "../types/config.js";
import { blinkConfigSchema, createDefaultConfig } from "../types/config.js";
import type { BlinkPaths } from "./paths.js";

export async function ensureBlinkDirectories(paths: BlinkPaths): Promise<void> {
  await mkdir(paths.home, { recursive: true });
  await mkdir(paths.schemaDir, { recursive: true });
  await mkdir(paths.sessionsDir, { recursive: true });
  await mkdir(paths.dashboardsDir, { recursive: true });
  await mkdir(paths.logsDir, { recursive: true });
  await mkdir(paths.exportsDir, { recursive: true });
}

export async function configExists(paths: BlinkPaths): Promise<boolean> {
  try {
    await access(paths.configFile, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function loadOrCreateConfig(paths: BlinkPaths): Promise<BlinkConfig> {
  await ensureBlinkDirectories(paths);
  if (!(await configExists(paths))) {
    const config = createDefaultConfig();
    await saveConfig(paths, config);
    return config;
  }
  return loadConfig(paths);
}

export async function loadConfig(paths: BlinkPaths): Promise<BlinkConfig> {
  const raw = await readFile(paths.configFile, "utf8");
  const parsed = JSON.parse(raw) as unknown;
  return blinkConfigSchema.parse(parsed);
}

export async function saveConfig(paths: BlinkPaths, config: BlinkConfig): Promise<void> {
  const validated = blinkConfigSchema.parse(config);
  const serialized = JSON.stringify(validated, null, 2);
  await writeFile(paths.configFile, `${serialized}\n`, "utf8");
}

export async function updateConfig(
  paths: BlinkPaths,
  updater: (current: BlinkConfig) => BlinkConfig
): Promise<BlinkConfig> {
  const current = await loadOrCreateConfig(paths);
  const next = updater(current);
  await saveConfig(paths, next);
  return next;
}
