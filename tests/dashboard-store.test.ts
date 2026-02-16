import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addWidget, createDashboard, getDashboard, listDashboards } from "../src/lib/dashboard-store.js";
import { resolveBlinkPaths } from "../src/lib/paths.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map(async (dir) => {
      await rm(dir, { recursive: true, force: true });
    })
  );
});

describe("dashboard store", () => {
  it("creates and lists dashboards", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "blink-dash-"));
    tempDirs.push(dir);
    const paths = resolveBlinkPaths(dir);

    const created = await createDashboard(paths, {
      title: "Revenue Overview",
      connection: "demo-sqlite"
    });

    const listed = await listDashboards(paths);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.id);
    expect(listed[0]?.title).toBe("Revenue Overview");
  });

  it("adds widgets to a dashboard", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "blink-dash-"));
    tempDirs.push(dir);
    const paths = resolveBlinkPaths(dir);

    const created = await createDashboard(paths, {
      title: "Activation",
      connection: "demo-sqlite"
    });
    await addWidget(paths, created.id, {
      title: "Weekly active users",
      question: "weekly active users",
      sql: "SELECT user_id FROM events LIMIT 10",
      vizType: "table"
    });

    const loaded = await getDashboard(paths, created.id);
    expect(loaded?.widgets).toHaveLength(1);
    expect(loaded?.widgets[0]?.title).toBe("Weekly active users");
  });
});
