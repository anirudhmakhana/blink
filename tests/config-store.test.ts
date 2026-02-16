import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ensureBlinkDirectories,
  loadConfig,
  loadOrCreateConfig,
  updateConfig
} from "../src/lib/config-store.js";
import { resolveBlinkPaths } from "../src/lib/paths.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map(async (dir) => {
      await rm(dir, { recursive: true, force: true });
    })
  );
});

describe("config store", () => {
  it("creates default config when missing", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "blink-test-"));
    tempDirs.push(dir);
    const paths = resolveBlinkPaths(dir);

    await ensureBlinkDirectories(paths);
    const config = await loadOrCreateConfig(paths);
    const raw = await readFile(paths.configFile, "utf8");

    expect(config.version).toBe(1);
    expect(config.providers.active).toBe("openai");
    expect(raw).toContain("\"providers\"");
  });

  it("updates and reloads config", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "blink-test-"));
    tempDirs.push(dir);
    const paths = resolveBlinkPaths(dir);

    await loadOrCreateConfig(paths);
    await updateConfig(paths, (current) => ({
      ...current,
      providers: {
        ...current.providers,
        active: "local",
        local: {
          ...current.providers.local,
          model: "llama3.2:3b"
        }
      }
    }));

    const config = await loadConfig(paths);
    expect(config.providers.active).toBe("local");
    expect(config.providers.local.model).toBe("llama3.2:3b");
  });
});
