# blink MVP Plan

This plan converts requirements into a delivery sequence with concrete acceptance criteria.

## Current Status (2026-02-16)
- `M0` complete:
  - Runnable TypeScript CLI scaffold
  - Config + provider setup (`openai` and `local`)
  - Test harness in place
- `M1` in progress:
  - `blink connect` implementation started
  - Demo data assets added for SQLite and Docker Postgres
- Dashboard foundation started:
  - Persistent dashboard spec store (`~/.blink/dashboards`)
  - Local dashboard server command scaffold
  - Chat-first assistant intents for listing/serving dashboards

## Immediate Sprint: Connect + Demo + SQL Visibility
Goal: a user can connect quickly to seeded local data and be ready for SQL-visible `ask/chat`.

### Sprint A: `blink connect`
Tasks:
- Implement interactive connect flow:
  - Connection name
  - DB type (`postgres` or `sqlite`)
  - Postgres secret mode (`env var` recommended, direct URL discouraged)
- Implement non-interactive connect flags:
  - `--name --type --url-env`
  - `--name --type --file`
- Implement `connect --list`
- Validate connectivity before save:
  - SQLite: open DB and run `SELECT 1`
  - Postgres: run `SELECT 1` through local `psql`
- Save validated connection metadata into `~/.blink/config.json`

Acceptance criteria:
- Invalid connection data is rejected with actionable errors
- Failed connectivity blocks save
- Saved connections are listed with non-secret summaries

### Sprint B: Demo environments
Tasks:
- Add SQLite seeding script with deterministic mock data
- Add Docker Postgres compose + init SQL with matching schema/data
- Add canonical SQL showcase queries:
  - Revenue trend
  - Revenue by country
  - Active users
  - Basic conversion/funnel
- Add demo docs with copy-paste commands

Acceptance criteria:
- New user can seed and connect SQLite demo in under 2 minutes
- Docker Postgres demo can start and connect without manual schema steps

### Sprint C: SQL transparency foundation (for upcoming `ask/chat`)
Tasks:
- Define query trace shape:
  - user question
  - selected tables
  - generated SQL
  - validation results
  - runtime metadata
- Ensure SQL output is shown by default prior to execution
- Ensure local logs capture generated SQL and runtime metadata with redaction
- Reserve session state for `/last` SQL display

Acceptance criteria:
- Every executed query can be traced locally with SQL + metadata
- SQL display is default-on with approval gate path ready

## Dashboard Initiative (New)
Goal: founders can save analytics views and reopen them locally without recreating SQL every time.

### Phase D0: Dashboard Foundation (in progress)
Tasks:
- Add dashboard data model and storage:
  - `dashboard` spec persisted as JSON in `~/.blink/dashboards`
  - widget model with title/question/sql/viz type
- Add dashboard runtime APIs:
  - list dashboards
  - create dashboard
  - add widget
  - run dashboard widgets against saved connection
- Add local server command:
  - `blink dashboard serve`
  - browser pages for dashboard index + dashboard detail
- Enforce existing SQL safety guardrails on widget SQL execution

Acceptance criteria:
- Dashboard definitions persist across process restarts
- Running a dashboard executes read-only SQL only
- Widget execution failures are isolated and shown per-widget

### Phase D1: Chat-to-Dashboard Save Flow
Tasks:
- Capture query trace in chat (`question`, `sql`, metadata)
- Add chat actions to save last query as dashboard widget
- Add chat action to append to existing dashboard
- Show confirmation with dashboard id and widget title

Acceptance criteria:
- Founder can go from chat result to saved dashboard in one flow
- Saved widget re-runs and matches query behavior

Current progress:
- `/save <dashboard-id>` command added in chat to persist the last query as a widget

### Phase D2: Dashboard Rendering Improvements
Tasks:
- Add widget rendering by type:
  - table, KPI, line, bar
- Add widget-level run metadata and truncation badges
- Add connection health/errors panel
- Improve dashboard page interaction states (loading/error/empty)

Acceptance criteria:
- Founders can visually scan core business metrics quickly
- Table and chart widgets render deterministically from query output

### Phase D3: Refresh and Editing
Tasks:
- Manual refresh-all and refresh widget
- Edit widget SQL/title/viz type
- Delete widget and delete dashboard
- Duplicate dashboard from template

Acceptance criteria:
- Dashboard maintenance does not require recreating from scratch
- Refresh is stable and uses existing timeout/max-row constraints

### Phase D4: Hardening
Tasks:
- Add tests for dashboard store and API handlers
- Add compatibility checks for SQLite and Postgres connections
- Improve logging for dashboard run events (redacted)
- Add docs for dashboard workflows and troubleshooting

Acceptance criteria:
- Dashboard flows are reliable under common startup schemas
- Failures are debuggable with local logs

## MVP Scope
- Local CLI on macOS and Linux
- Postgres and SQLite adapters
- Commands: `init`, `connect`, `schema`, `chat`, `ask`, `sessions`
- Safe read-only SQL pipeline
- Terminal result rendering + export + ASCII charts
- Session follow-up support

Out of scope for MVP:
- Multi-user or cloud features
- Write queries
- Dashboard builder

## Milestones

### M0: Foundation and Skeleton (Complete)
Deliverables:
- CLI command router
- Config bootstrap and storage layout
- Provider config model and validation
- Build + tests

### M1: Connections and Schema Cache (In Progress)
Deliverables:
- `blink connect` and `connect --list`
- Postgres and SQLite connection testing
- Connection persistence in config
- `blink schema --conn <name> [--refresh] [--summary]`
- Schema cache with fallback behavior

Acceptance criteria:
- Postgres and SQLite connections validate reliably
- Schema cache is created and reusable
- Summary output is readable and useful

### M2: Planning and SQL Generation
Deliverables:
- Intent classifier
- Table selector
- Dialect-aware SQL generator
- Clarification path for low-confidence table selection

Acceptance criteria:
- Typical startup questions generate usable SQL
- Prompt context uses schema subset, not full schema

### M3: Safety and Validation
Deliverables:
- Read-only SQL policy
- Schema compliance checks
- Timeout and row cap enforcement
- Approval gate with `--yes` override

Acceptance criteria:
- Write/admin SQL blocked
- Unknown identifiers caught pre-execution
- Limits enforced consistently

### M4: Execution and Rendering
Deliverables:
- Execution engine
- Table renderer
- CSV/JSON export
- ASCII line/bar charts
- Grounded explanation output

Acceptance criteria:
- `blink ask` works end-to-end
- Output includes duration, row count, truncation
- Explanations never invent numbers

### M5: Chat Sessions and Follow-Ups
Deliverables:
- Interactive chat loop
- Slash commands (`/schema`, `/tables`, `/last`, `/export`, `/help`, `/exit`)
- Local JSONL sessions
- `sessions list|resume|delete`

Acceptance criteria:
- Follow-up questions retain context correctly
- Session resume restores usable prior state

### M6: Hardening and Ship Readiness
Deliverables:
- Expanded tests (validator, introspection, command parsing, output parsing)
- Integration tests on representative startup schemas
- macOS and Linux install/runtime validation
- Troubleshooting docs and performance checks

Acceptance criteria:
- All MVP exit criteria pass
- Time to first insight under 2 minutes in scripted flow

## Demo Showcase Flow
1. Seed SQLite demo:
```bash
npm run demo:sqlite:seed
```
2. Connect SQLite demo:
```bash
npm run dev -- connect --non-interactive --name demo-sqlite --type sqlite --file ./demo/sqlite/blink_demo.sqlite
```
3. List and verify connections:
```bash
npm run dev -- connect --list
```
4. Run canonical SQL (manual client until `ask/chat` is complete):
  - `demo/sql/showcase_queries.sql`
5. Use same dataset for upcoming `ask` and `chat` validation.

## Risks and Mitigations
- Risk: local environment lacks `psql` for Postgres validation.
- Mitigation: fail with explicit install guidance and keep SQLite demo path first.

- Risk: plaintext Postgres URLs may be accidentally persisted.
- Mitigation: default to env-var flow; explicit warning/flag for direct URL.

- Risk: schema prompt bloat on wide schemas.
- Mitigation: strict table selection before SQL generation.

## MVP Exit Checklist
- [ ] Postgres + SQLite connect works
- [ ] Chat mode works end-to-end
- [ ] SQL safety blocks writes
- [ ] Schema compliance catches unknown identifiers
- [ ] Table rendering and export works
- [ ] Charts render for time series and top-N
- [ ] Session follow-ups work
