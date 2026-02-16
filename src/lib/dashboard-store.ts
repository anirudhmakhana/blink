import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BlinkPaths } from "./paths.js";
import { dashboardSchema, type Dashboard, type DashboardSummary, type WidgetVizType } from "../types/dashboard.js";

export async function listDashboards(paths: BlinkPaths): Promise<DashboardSummary[]> {
  await ensureDashboardsDir(paths);
  const files = await readdir(paths.dashboardsDir);
  const dashboards: DashboardSummary[] = [];

  for (const file of files) {
    if (!file.endsWith(".json")) {
      continue;
    }
    const fullPath = path.join(paths.dashboardsDir, file);
    const raw = await readFile(fullPath, "utf8");
    const parsed = dashboardSchema.parse(JSON.parse(raw) as unknown);
    dashboards.push({
      id: parsed.id,
      title: parsed.title,
      connection: parsed.connection,
      widgetCount: parsed.widgets.length,
      updatedAt: parsed.updatedAt
    });
  }

  return dashboards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getDashboard(paths: BlinkPaths, id: string): Promise<Dashboard | null> {
  await ensureDashboardsDir(paths);
  const file = dashboardFilePath(paths, id);
  try {
    const raw = await readFile(file, "utf8");
    return dashboardSchema.parse(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function createDashboard(
  paths: BlinkPaths,
  input: { id?: string; title: string; connection: string }
): Promise<Dashboard> {
  const id = sanitizeId(input.id ?? slugify(input.title));
  const existing = await getDashboard(paths, id);
  if (existing) {
    throw new Error(`Dashboard '${id}' already exists.`);
  }

  const now = new Date().toISOString();
  const dashboard: Dashboard = {
    id,
    title: input.title.trim(),
    connection: input.connection.trim(),
    widgets: [],
    createdAt: now,
    updatedAt: now
  };

  await saveDashboard(paths, dashboard);
  return dashboard;
}

export async function upsertDashboard(paths: BlinkPaths, dashboard: Dashboard): Promise<Dashboard> {
  const validated = dashboardSchema.parse(dashboard);
  await saveDashboard(paths, validated);
  return validated;
}

export async function addWidget(
  paths: BlinkPaths,
  dashboardId: string,
  widget: {
    title: string;
    question: string;
    sql: string;
    vizType: WidgetVizType;
  }
): Promise<Dashboard> {
  const dashboard = await getDashboard(paths, dashboardId);
  if (!dashboard) {
    throw new Error(`Dashboard '${dashboardId}' does not exist.`);
  }

  const now = new Date().toISOString();
  dashboard.widgets.push({
    id: randomUUID(),
    title: widget.title.trim(),
    question: widget.question.trim(),
    sql: widget.sql.trim(),
    vizType: widget.vizType,
    createdAt: now,
    updatedAt: now
  });
  dashboard.updatedAt = now;

  await saveDashboard(paths, dashboard);
  return dashboard;
}

export async function ensureDashboardsDir(paths: BlinkPaths): Promise<void> {
  await mkdir(paths.dashboardsDir, { recursive: true });
}

async function saveDashboard(paths: BlinkPaths, dashboard: Dashboard): Promise<void> {
  await ensureDashboardsDir(paths);
  const file = dashboardFilePath(paths, dashboard.id);
  const serialized = JSON.stringify(dashboardSchema.parse(dashboard), null, 2);
  await writeFile(file, `${serialized}\n`, "utf8");
}

function dashboardFilePath(paths: BlinkPaths, id: string): string {
  return path.join(paths.dashboardsDir, `${sanitizeId(id)}.json`);
}

function sanitizeId(input: string): string {
  const normalized = input.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/-+/g, "-");
  if (!normalized) {
    return "dashboard";
  }
  return normalized;
}

function slugify(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
}
