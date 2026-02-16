import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { loadOrCreateConfig } from "../lib/config-store.js";
import { addWidget, createDashboard, getDashboard, listDashboards } from "../lib/dashboard-store.js";
import { printHeader, printInfo } from "../lib/console.js";
import { resolveBlinkPaths } from "../lib/paths.js";
import { enforceLimit, validateReadOnlySql } from "../lib/sql-safety.js";
import { executeSqliteQuery } from "../lib/sqlite-runtime.js";
import { widgetVizTypeSchema } from "../types/dashboard.js";

export type DashboardServeOptions = {
  port?: number;
};

export async function runDashboardList(): Promise<void> {
  const paths = resolveBlinkPaths();
  const dashboards = await listDashboards(paths);
  if (dashboards.length === 0) {
    printInfo("No dashboards saved yet.");
    return;
  }

  printHeader("dashboards");
  for (const dashboard of dashboards) {
    printInfo(
      `- ${dashboard.id} | ${dashboard.title} | conn=${dashboard.connection} | widgets=${dashboard.widgetCount}`
    );
  }
}

export async function runDashboardServe(options: DashboardServeOptions): Promise<void> {
  const port = options.port ?? 7357;
  const server = createServer((req, res) => {
    void handleRequest(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      resolve();
    });
  });

  printHeader("dashboard server");
  printInfo(`http://127.0.0.1:${port}`);
  printInfo("Press Ctrl+C to stop.");
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
  const pathname = url.pathname;
  const paths = resolveBlinkPaths();

  try {
    if (method === "GET" && pathname === "/") {
      sendHtml(res, dashboardHomeHtml());
      return;
    }

    if (method === "GET" && pathname.startsWith("/dashboard/")) {
      const dashboardId = decodeURIComponent(pathname.split("/")[2] ?? "");
      sendHtml(res, dashboardDetailHtml(dashboardId));
      return;
    }

    if (method === "GET" && pathname === "/api/connections") {
      const config = await loadOrCreateConfig(paths);
      const data = Object.values(config.connections).map((conn) => ({
        name: conn.name,
        type: conn.type
      }));
      sendJson(res, 200, data);
      return;
    }

    if (pathname === "/api/dashboards" && method === "GET") {
      const dashboards = await listDashboards(paths);
      sendJson(res, 200, dashboards);
      return;
    }

    if (pathname === "/api/dashboards" && method === "POST") {
      const config = await loadOrCreateConfig(paths);
      const body = (await readJsonBody(req)) as { id?: string; title?: string; connection?: string };
      if (!body.title || !body.connection) {
        sendJson(res, 400, { error: "title and connection are required" });
        return;
      }
      if (!config.connections[body.connection]) {
        sendJson(res, 400, { error: `Unknown connection '${body.connection}'` });
        return;
      }

      const dashboard = await createDashboard(paths, {
        id: body.id,
        title: body.title,
        connection: body.connection
      });
      sendJson(res, 201, dashboard);
      return;
    }

    const dashboardMatch = pathname.match(/^\/api\/dashboards\/([^/]+)$/);
    if (dashboardMatch && method === "GET") {
      const id = decodeURIComponent(dashboardMatch[1] ?? "");
      const dashboard = await getDashboard(paths, id);
      if (!dashboard) {
        sendJson(res, 404, { error: "Dashboard not found" });
        return;
      }
      sendJson(res, 200, dashboard);
      return;
    }

    const widgetMatch = pathname.match(/^\/api\/dashboards\/([^/]+)\/widgets$/);
    if (widgetMatch && method === "POST") {
      const id = decodeURIComponent(widgetMatch[1] ?? "");
      const body = (await readJsonBody(req)) as {
        title?: string;
        question?: string;
        sql?: string;
        vizType?: string;
      };
      if (!body.title || !body.question || !body.sql || !body.vizType) {
        sendJson(res, 400, { error: "title, question, sql, vizType are required" });
        return;
      }
      const vizTypeResult = widgetVizTypeSchema.safeParse(body.vizType);
      if (!vizTypeResult.success) {
        sendJson(res, 400, { error: "vizType must be one of table|line|bar|kpi" });
        return;
      }

      const safe = validateReadOnlySql(body.sql);
      if (!safe.ok) {
        sendJson(res, 400, { error: safe.reason ?? "Unsafe SQL" });
        return;
      }

      const dashboard = await addWidget(paths, id, {
        title: body.title,
        question: body.question,
        sql: safe.sanitizedSql,
        vizType: vizTypeResult.data
      });
      sendJson(res, 200, dashboard);
      return;
    }

    const runMatch = pathname.match(/^\/api\/dashboards\/([^/]+)\/run$/);
    if (runMatch && (method === "GET" || method === "POST")) {
      const id = decodeURIComponent(runMatch[1] ?? "");
      const dashboard = await getDashboard(paths, id);
      if (!dashboard) {
        sendJson(res, 404, { error: "Dashboard not found" });
        return;
      }
      const config = await loadOrCreateConfig(paths);
      const connection = config.connections[dashboard.connection];
      if (!connection) {
        sendJson(res, 400, { error: `Connection '${dashboard.connection}' not found.` });
        return;
      }
      if (connection.type !== "sqlite") {
        sendJson(res, 400, { error: "Dashboard execution currently supports sqlite connections only." });
        return;
      }

      const maxRows = config.defaults.maxRows;
      const widgets = dashboard.widgets.map((widget) => {
        const safety = validateReadOnlySql(widget.sql);
        if (!safety.ok) {
          return {
            widgetId: widget.id,
            title: widget.title,
            vizType: widget.vizType,
            status: "error",
            error: safety.reason ?? "Unsafe SQL"
          };
        }
        const sql = enforceLimit(safety.sanitizedSql, maxRows);
        try {
          const result = executeSqliteQuery(connection.filePath, sql, maxRows);
          return {
            widgetId: widget.id,
            title: widget.title,
            vizType: widget.vizType,
            status: "ok",
            sql,
            rowCount: result.rowCount,
            durationMs: result.durationMs,
            truncated: result.truncated,
            rows: result.rows
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return {
            widgetId: widget.id,
            title: widget.title,
            vizType: widget.vizType,
            status: "error",
            sql,
            error: message
          };
        }
      });

      sendJson(res, 200, {
        dashboard: {
          id: dashboard.id,
          title: dashboard.title,
          connection: dashboard.connection
        },
        widgets
      });
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendJson(res, 500, { error: message });
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function sendHtml(res: ServerResponse, html: string): void {
  res.statusCode = 200;
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(html);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) {
    return {};
  }
  return JSON.parse(text) as unknown;
}

function dashboardHomeHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Blink Dashboards</title>
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
        background: #0a0a0b; color: #fafafa;
        padding: 2.5rem; max-width: 1100px; margin: 0 auto;
      }
      h1 { font-size: 1.75rem; font-weight: 700; letter-spacing: -0.025em; }
      .subtitle { color: #71717a; margin-top: 0.25rem; font-size: 0.95rem; }
      .create-bar {
        margin-top: 2rem; display: flex; gap: 0.75rem; align-items: flex-end;
        flex-wrap: wrap;
      }
      .create-bar label { font-size: 0.8rem; color: #a1a1aa; display: flex; flex-direction: column; gap: 0.3rem; }
      .create-bar input, .create-bar select {
        background: #141416; border: 1px solid #27272a; border-radius: 8px;
        color: #fafafa; padding: 0.5rem 0.75rem; font-size: 0.9rem; min-width: 200px;
      }
      .create-bar input:focus, .create-bar select:focus { outline: none; border-color: #6366f1; }
      .create-bar button {
        background: #6366f1; color: #fff; border: none; border-radius: 8px;
        padding: 0.5rem 1.25rem; font-size: 0.9rem; cursor: pointer; font-weight: 500;
        align-self: flex-end; white-space: nowrap;
      }
      .create-bar button:hover { background: #4f46e5; }
      #create-status { color: #a1a1aa; font-size: 0.85rem; margin-top: 0.5rem; min-height: 1.2em; }
      .section-title { font-size: 1.1rem; font-weight: 600; margin-top: 2.5rem; margin-bottom: 1rem; }
      .grid {
        display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
        gap: 1rem;
      }
      .dash-card {
        background: #141416; border: 1px solid #27272a; border-radius: 12px;
        padding: 1.25rem; text-decoration: none; color: inherit;
        transition: border-color 0.15s, background 0.15s; display: block;
      }
      .dash-card:hover { border-color: #6366f1; background: #1a1a1e; }
      .dash-card .card-title { font-weight: 600; font-size: 1rem; }
      .dash-card .card-meta { color: #71717a; font-size: 0.8rem; margin-top: 0.4rem; }
      .empty { color: #71717a; font-size: 0.9rem; padding: 1rem 0; }
    </style>
  </head>
  <body>
    <h1>Blink Dashboards</h1>
    <p class="subtitle">Local-first, founder-friendly saved views.</p>

    <form id="create-form" class="create-bar">
      <label>Title<input id="title" required placeholder="Revenue Overview"/></label>
      <label>Connection<select id="connection" required></select></label>
      <button type="submit">Create Dashboard</button>
    </form>
    <p id="create-status"></p>

    <h2 class="section-title">Saved Dashboards</h2>
    <div id="dashboards" class="grid"></div>

    <script>
      const dashboardsEl = document.getElementById("dashboards");
      const connectionEl = document.getElementById("connection");
      const statusEl = document.getElementById("create-status");

      async function loadConnections() {
        const res = await fetch("/api/connections");
        const data = await res.json();
        connectionEl.innerHTML = "";
        for (const conn of data) {
          const opt = document.createElement("option");
          opt.value = conn.name;
          opt.textContent = conn.name + " (" + conn.type + ")";
          connectionEl.appendChild(opt);
        }
      }

      async function loadDashboards() {
        const res = await fetch("/api/dashboards");
        const data = await res.json();
        dashboardsEl.innerHTML = "";
        if (data.length === 0) {
          dashboardsEl.innerHTML = '<p class="empty">No dashboards yet. Create one above.</p>';
          return;
        }
        for (const d of data) {
          const a = document.createElement("a");
          a.className = "dash-card";
          a.href = "/dashboard/" + encodeURIComponent(d.id);
          a.innerHTML = '<div class="card-title">' + escapeHtml(d.title) + '</div>'
            + '<div class="card-meta">' + escapeHtml(d.connection) + ' &middot; '
            + d.widgetCount + ' widget' + (d.widgetCount === 1 ? '' : 's') + '</div>';
          dashboardsEl.appendChild(a);
        }
      }

      function escapeHtml(t) {
        return String(t).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
      }

      document.getElementById("create-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        statusEl.textContent = "Creating...";
        const title = document.getElementById("title").value;
        const connection = connectionEl.value;
        const res = await fetch("/api/dashboards", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title, connection })
        });
        const data = await res.json();
        if (!res.ok) {
          statusEl.textContent = data.error || "Failed to create dashboard";
          return;
        }
        statusEl.textContent = "";
        document.getElementById("title").value = "";
        await loadDashboards();
      });

      Promise.all([loadConnections(), loadDashboards()]);
    </script>
  </body>
</html>`;
}

function dashboardDetailHtml(dashboardId: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Dashboard ${escapeHtml(dashboardId)}</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
        background: #0a0a0b; color: #fafafa;
        padding: 2rem 2.5rem; max-width: 1400px; margin: 0 auto;
      }
      a { color: #6366f1; text-decoration: none; }
      a:hover { text-decoration: underline; }
      .back { font-size: 0.85rem; color: #a1a1aa; }
      .back:hover { color: #fafafa; }
      h1 { font-size: 1.75rem; font-weight: 700; letter-spacing: -0.025em; margin-top: 0.75rem; }
      #meta { color: #71717a; font-size: 0.85rem; margin-top: 0.25rem; }

      /* Widget results grid */
      .widget-grid {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(480px, 1fr));
        gap: 1.25rem; margin-top: 1.5rem;
      }
      .widget-card {
        background: #141416; border: 1px solid #27272a; border-radius: 12px;
        padding: 1.25rem; display: flex; flex-direction: column;
      }
      .widget-card .wc-title { font-weight: 600; font-size: 1rem; margin-bottom: 0.75rem; }
      .widget-card .wc-body { flex: 1; min-height: 0; }
      .widget-card .wc-footer {
        margin-top: 0.75rem; padding-top: 0.6rem; border-top: 1px solid #27272a;
        font-size: 0.75rem; color: #71717a; display: flex; gap: 0.75rem; flex-wrap: wrap;
      }
      .badge-trunc {
        background: #422006; color: #fb923c; padding: 0.1rem 0.45rem;
        border-radius: 4px; font-size: 0.7rem; font-weight: 500;
      }
      .wc-error { color: #f87171; font-size: 0.9rem; }

      /* Loading spinner */
      .spinner {
        display: flex; align-items: center; gap: 0.5rem;
        color: #71717a; font-size: 0.85rem; padding: 2rem 0;
      }
      .spinner::before {
        content: ""; width: 16px; height: 16px; border: 2px solid #27272a;
        border-top-color: #6366f1; border-radius: 50%;
        animation: spin 0.6s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }

      /* Dark table */
      .dark-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; font-variant-numeric: tabular-nums; }
      .dark-table th {
        text-align: left; padding: 0.4rem 0.6rem; background: #1c1c1f;
        border-bottom: 1px solid #27272a; color: #a1a1aa; font-weight: 500;
        font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.04em;
      }
      .dark-table td { padding: 0.35rem 0.6rem; border-bottom: 1px solid #1e1e21; }
      .dark-table tr:hover td { background: #1a1a1e; }

      /* KPI cards */
      .kpi-grid { display: flex; gap: 1rem; flex-wrap: wrap; }
      .kpi-item {
        flex: 1; min-width: 120px; background: #1c1c1f; border-radius: 8px;
        padding: 1rem; text-align: center;
      }
      .kpi-value { font-size: 1.8rem; font-weight: 700; letter-spacing: -0.03em; color: #fafafa; }
      .kpi-label { font-size: 0.8rem; color: #a1a1aa; margin-top: 0.25rem; }
      .kpi-pct { color: #34d399; }

      /* Add widget form */
      details { margin-top: 2rem; }
      details summary {
        cursor: pointer; font-size: 0.9rem; color: #a1a1aa; padding: 0.5rem 0;
        list-style: none;
      }
      details summary::before { content: "+ "; color: #6366f1; font-weight: 600; }
      details[open] summary::before { content: "- "; }
      .add-form {
        background: #141416; border: 1px solid #27272a; border-radius: 12px;
        padding: 1.25rem; margin-top: 0.75rem;
      }
      .add-form label { display: block; font-size: 0.8rem; color: #a1a1aa; margin-top: 0.75rem; }
      .add-form label:first-child { margin-top: 0; }
      .add-form input, .add-form select, .add-form textarea {
        width: 100%; background: #0a0a0b; border: 1px solid #27272a; border-radius: 8px;
        color: #fafafa; padding: 0.5rem 0.75rem; font-size: 0.85rem; margin-top: 0.3rem;
        font-family: inherit;
      }
      .add-form textarea { min-height: 100px; font-family: ui-monospace, monospace; font-size: 0.8rem; }
      .add-form input:focus, .add-form select:focus, .add-form textarea:focus { outline: none; border-color: #6366f1; }
      .add-form button {
        margin-top: 1rem; background: #6366f1; color: #fff; border: none;
        border-radius: 8px; padding: 0.5rem 1.25rem; cursor: pointer; font-weight: 500;
        font-size: 0.85rem;
      }
      .add-form button:hover { background: #4f46e5; }
      #widget-status { color: #a1a1aa; font-size: 0.8rem; margin-top: 0.5rem; min-height: 1em; }

      /* Chart canvas */
      .chart-wrap { position: relative; width: 100%; min-height: 220px; }
      .chart-wrap canvas { width: 100% !important; }
    </style>
  </head>
  <body>
    <a href="/" class="back">← Dashboards</a>
    <h1 id="title">Dashboard</h1>
    <p id="meta"></p>

    <div id="results" class="widget-grid"></div>

    <details>
      <summary>Add Widget</summary>
      <div class="add-form">
        <form id="widget-form">
          <label>Widget title<input id="widget-title" required/></label>
          <label>Question<input id="widget-question" required/></label>
          <label>Visualization
            <select id="widget-viz">
              <option value="table">table</option>
              <option value="line">line</option>
              <option value="bar">bar</option>
              <option value="kpi">kpi</option>
            </select>
          </label>
          <label>SQL<textarea id="widget-sql" required></textarea></label>
          <button type="submit">Add Widget</button>
        </form>
        <p id="widget-status"></p>
      </div>
    </details>

    <script>
      const DASH_ID = ${JSON.stringify(dashboardId)};
      const CHART_COLORS = ["#6366f1","#22d3ee","#a78bfa","#f472b6","#34d399","#fb923c"];
      const chartInstances = {};

      function esc(t) {
        return String(t).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
      }

      function prettyLabel(col) {
        return col.replace(/_/g, " ");
      }

      function isPercentCol(col) {
        return /pct|percent|rate/i.test(col);
      }

      /* ---- Load dashboard metadata ---- */
      async function loadDashboard() {
        const res = await fetch("/api/dashboards/" + encodeURIComponent(DASH_ID));
        if (!res.ok) { document.body.innerHTML = '<p style="color:#f87171;padding:2rem">Dashboard not found.</p>'; return; }
        const data = await res.json();
        document.getElementById("title").textContent = data.title;
        document.getElementById("meta").textContent = data.connection + " \\u00b7 " + data.widgets.length + " widget" + (data.widgets.length === 1 ? "" : "s");
        runDashboard(data.widgets);
      }

      /* ---- Run all widgets ---- */
      async function runDashboard(widgets) {
        const resultsEl = document.getElementById("results");
        resultsEl.innerHTML = "";

        // Show loading placeholders
        for (const w of widgets) {
          const card = document.createElement("div");
          card.className = "widget-card";
          card.id = "wc-" + w.id;
          card.innerHTML = '<div class="wc-title">' + esc(w.title) + '</div>'
            + '<div class="wc-body"><div class="spinner">Running query\\u2026</div></div>';
          resultsEl.appendChild(card);
        }

        // Fetch results
        const res = await fetch("/api/dashboards/" + encodeURIComponent(DASH_ID) + "/run", { method: "POST" });
        if (!res.ok) {
          resultsEl.innerHTML = '<p class="wc-error">Failed to run dashboard.</p>';
          return;
        }
        const data = await res.json();

        for (const w of data.widgets) {
          const card = document.getElementById("wc-" + w.widgetId);
          if (!card) continue;
          const body = card.querySelector(".wc-body");

          if (w.status !== "ok") {
            body.innerHTML = '<p class="wc-error">' + esc(w.error || "Unknown error") + '</p>';
            continue;
          }

          const rows = w.rows || [];
          body.innerHTML = "";

          if (rows.length === 0) {
            body.innerHTML = '<p style="color:#71717a;font-size:0.85rem">(no rows)</p>';
          } else {
            const vizType = w.vizType || "table";
            renderWidget(body, vizType, rows, w.widgetId);
          }

          // Footer
          const footer = document.createElement("div");
          footer.className = "wc-footer";
          footer.innerHTML = '<span>' + w.rowCount + ' row' + (w.rowCount === 1 ? '' : 's') + '</span>'
            + '<span>' + w.durationMs + 'ms</span>'
            + (w.truncated ? '<span class="badge-trunc">truncated</span>' : '');
          card.appendChild(footer);
        }
      }

      /* ---- Render by vizType ---- */
      function renderWidget(container, vizType, rows, widgetId) {
        const columns = Object.keys(rows[0]);
        const hasChart = typeof Chart !== "undefined";

        if (vizType === "kpi") {
          renderKpi(container, rows, columns);
        } else if (vizType === "line" && hasChart) {
          renderLineChart(container, rows, columns, widgetId);
        } else if (vizType === "bar" && hasChart) {
          renderBarChart(container, rows, columns, widgetId);
        } else {
          renderTable(container, rows, columns);
        }
      }

      /* ---- Table renderer ---- */
      function renderTable(container, rows, columns) {
        let html = '<table class="dark-table"><thead><tr>';
        for (const c of columns) html += "<th>" + esc(prettyLabel(c)) + "</th>";
        html += "</tr></thead><tbody>";
        for (const row of rows.slice(0, 100)) {
          html += "<tr>";
          for (const c of columns) html += "<td>" + esc(row[c] ?? "") + "</td>";
          html += "</tr>";
        }
        html += "</tbody></table>";
        container.innerHTML = html;
      }

      /* ---- KPI renderer ---- */
      function renderKpi(container, rows, columns) {
        const row = rows[0];
        const grid = document.createElement("div");
        grid.className = "kpi-grid";
        for (const col of columns) {
          const val = row[col];
          const item = document.createElement("div");
          item.className = "kpi-item";
          const isPct = isPercentCol(col);
          const display = isPct ? parseFloat(val).toFixed(1) + "%" : val;
          item.innerHTML = '<div class="kpi-value' + (isPct ? ' kpi-pct' : '') + '">'
            + esc(display) + '</div><div class="kpi-label">' + esc(prettyLabel(col)) + '</div>';
          grid.appendChild(item);
        }
        container.appendChild(grid);
      }

      /* ---- Chart helpers ---- */
      function chartDarkDefaults() {
        return {
          color: "#a1a1aa",
          borderColor: "#27272a",
          backgroundColor: "#141416"
        };
      }

      function darkScales(type) {
        return {
          x: {
            ticks: { color: "#71717a", font: { size: 11 } },
            grid: { color: "#1e1e21" },
            border: { color: "#27272a" }
          },
          y: {
            ticks: { color: "#71717a", font: { size: 11 } },
            grid: { color: "#1e1e21" },
            border: { color: "#27272a" },
            beginAtZero: type === "bar"
          }
        };
      }

      function darkTooltip() {
        return {
          backgroundColor: "#1c1c1f",
          titleColor: "#fafafa",
          bodyColor: "#a1a1aa",
          borderColor: "#27272a",
          borderWidth: 1,
          cornerRadius: 6,
          padding: 10
        };
      }

      /* ---- Line chart ---- */
      function renderLineChart(container, rows, columns, widgetId) {
        const labels = rows.map(r => r[columns[0]]);
        const seriesCols = columns.slice(1);

        const wrap = document.createElement("div");
        wrap.className = "chart-wrap";
        const canvas = document.createElement("canvas");
        wrap.appendChild(canvas);
        container.appendChild(wrap);

        if (chartInstances[widgetId]) chartInstances[widgetId].destroy();

        chartInstances[widgetId] = new Chart(canvas, {
          type: "line",
          data: {
            labels,
            datasets: seriesCols.map((col, i) => ({
              label: prettyLabel(col),
              data: rows.map(r => Number(r[col]) || 0),
              borderColor: CHART_COLORS[i % CHART_COLORS.length],
              backgroundColor: CHART_COLORS[i % CHART_COLORS.length] + "20",
              fill: true,
              tension: 0.3,
              pointRadius: rows.length > 30 ? 0 : 3,
              pointHoverRadius: 5,
              borderWidth: 2
            }))
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: seriesCols.length > 1, labels: { color: "#a1a1aa" } },
              tooltip: darkTooltip()
            },
            scales: darkScales("line")
          }
        });
      }

      /* ---- Bar chart ---- */
      function renderBarChart(container, rows, columns, widgetId) {
        const labels = rows.map(r => r[columns[0]]);
        const seriesCols = columns.slice(1);

        const wrap = document.createElement("div");
        wrap.className = "chart-wrap";
        const canvas = document.createElement("canvas");
        wrap.appendChild(canvas);
        container.appendChild(wrap);

        if (chartInstances[widgetId]) chartInstances[widgetId].destroy();

        chartInstances[widgetId] = new Chart(canvas, {
          type: "bar",
          data: {
            labels,
            datasets: seriesCols.map((col, i) => ({
              label: prettyLabel(col),
              data: rows.map(r => Number(r[col]) || 0),
              backgroundColor: CHART_COLORS[i % CHART_COLORS.length] + "cc",
              borderColor: CHART_COLORS[i % CHART_COLORS.length],
              borderWidth: 1,
              borderRadius: 4,
              borderSkipped: false
            }))
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: seriesCols.length > 1, labels: { color: "#a1a1aa" } },
              tooltip: darkTooltip()
            },
            scales: darkScales("bar")
          }
        });
      }

      /* ---- Widget form ---- */
      document.getElementById("widget-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const body = {
          title: document.getElementById("widget-title").value,
          question: document.getElementById("widget-question").value,
          sql: document.getElementById("widget-sql").value,
          vizType: document.getElementById("widget-viz").value
        };
        const res = await fetch("/api/dashboards/" + encodeURIComponent(DASH_ID) + "/widgets", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        const st = document.getElementById("widget-status");
        if (!res.ok) { st.textContent = data.error || "Failed"; return; }
        st.textContent = "Widget added";
        document.getElementById("widget-title").value = "";
        document.getElementById("widget-question").value = "";
        document.getElementById("widget-sql").value = "";
        await loadDashboard();
      });

      /* ---- Auto-run on load ---- */
      loadDashboard();
    </script>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}
