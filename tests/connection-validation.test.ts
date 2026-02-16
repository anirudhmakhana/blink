import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  parsePostgresUrl,
  resolvePostgresUrl,
  summarizeConnection,
  testSqliteConnection
} from "../src/lib/connection-validation.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map(async (dir) => {
      await rm(dir, { recursive: true, force: true });
    })
  );
});

describe("connection validation helpers", () => {
  it("parses postgres URL details", () => {
    const parsed = parsePostgresUrl(
      "postgresql://demo_user:demo_pass@localhost:5432/blink_demo?sslmode=disable"
    );
    expect(parsed.host).toBe("localhost");
    expect(parsed.port).toBe("5432");
    expect(parsed.username).toBe("demo_user");
    expect(parsed.password).toBe("demo_pass");
    expect(parsed.database).toBe("blink_demo");
    expect(parsed.sslMode).toBe("disable");
  });

  it("prefers env var postgres URL when present", () => {
    process.env.BLINK_TEST_DATABASE_URL = "postgresql://env_user:env_pass@localhost:5432/db";
    const resolved = resolvePostgresUrl({
      name: "prod",
      type: "postgres",
      urlEnvVar: "BLINK_TEST_DATABASE_URL",
      url: "postgresql://fallback_user:fallback_pass@localhost:5432/db"
    });
    expect(resolved).toContain("env_user");
    delete process.env.BLINK_TEST_DATABASE_URL;
  });

  it("opens sqlite path and creates db file", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "blink-sqlite-"));
    tempDirs.push(dir);
    const filePath = path.join(dir, "demo.sqlite");

    await testSqliteConnection(filePath);
    const fileStat = await stat(filePath);

    expect(fileStat.isFile()).toBe(true);
  });

  it("summarizes postgres url without plaintext password", () => {
    const summary = summarizeConnection({
      name: "prod",
      type: "postgres",
      url: "postgresql://demo_user:supersecret@localhost:5432/blink_demo"
    });
    expect(summary).toContain("***");
    expect(summary).not.toContain("supersecret");
  });
});
