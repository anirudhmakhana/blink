# blink

blink is an open-source, local-first terminal copilot that connects to your database and answers business questions fast.

It replaces lightweight dashboards and ad hoc "can you run this SQL?" requests by letting startup teams:
- Ask questions in plain English
- See generated SQL before execution
- Run queries safely with guardrails
- Get results, ASCII charts, and a grounded summary
- Ask follow-up questions in the same session

## Target Users
- Founders
- Ops and growth teams
- Product teams
- Early engineers at startups with a database but no time to build dashboards

## Non-Goals (MVP)
- Not a full BI platform
- Not a dashboard builder
- Not multi-user
- Not cloud hosted
- Not writing to the database in MVP

## Core Capabilities (MVP)
- Local CLI workflow on macOS and Linux
- Postgres and SQLite support
- Schema introspection and caching
- Interactive chat mode and one-shot ask mode
- SQL generation with dialect awareness
- Read-only SQL enforcement and approval gate
- Result rendering, export (`csv`, `json`), and basic ASCII charting
- Session memory for follow-up questions

## Install
```bash
npm i -g blink-cli
blink --help
```

## Local Development
```bash
npm install
npm run build
node dist/index.js --help
```

For faster iteration:
```bash
npm run dev -- --help
```

## Chat-First UX
Run `blink` with no subcommand to use the terminal assistant flow:
```bash
npm run dev --
```

From there you can chat to:
- initialize blink
- seed demo sqlite data
- connect databases
- list connections
- list or open dashboards
- start analytics chat

## Local Dashboards (Preview)
Start the local dashboard server:
```bash
npm run dev -- dashboard serve
```

Then open:
```text
http://127.0.0.1:7357
```

From analytics chat, save the last executed query into a dashboard:
```text
/save revenue-overview
```

## Demo Data
Seed a local SQLite demo database:
```bash
npm run demo:sqlite:seed
```

Connect it:
```bash
npm run dev -- connect --non-interactive --name demo-sqlite --type sqlite --file ./demo/sqlite/blink_demo.sqlite
npm run dev -- connect --list
```

Optional Docker Postgres demo setup is documented in `demo/README.md`.

## Quickstart (2-Minute Path)
1. Initialize local config:
```bash
blink init
```
2. Add a database connection:
```bash
blink connect
```
3. Introspect schema and cache metadata:
```bash
blink schema --conn prod --refresh
```
4. Ask a one-shot question:
```bash
blink ask "revenue last 30 days" --conn prod
```
5. Start an interactive session:
```bash
blink chat --conn prod
```

## Trust and Safety Defaults
- Generated SQL is shown before execution by default
- Non-read-only SQL is blocked
- Schema compliance validates table and column references
- Query timeout and max-row caps are enforced
- Manual approval is required unless `--yes` is passed

## Privacy and Security
- Local-only execution and storage
- No database rows sent outside by default
- Secrets should be provided via environment variables in MVP
- No plaintext secret storage by default
- Local logs are redacted by default and can be disabled

## Documentation
- CLI reference: `cli_reference.md`
- System architecture: `architecture.md`
- Delivery plan: `plan.md`

## Project Status
Current status: pre-MVP implementation phase.

Current implementation status in this repository: `M0` foundation skeleton.
- Runnable TypeScript CLI with command routing
- `blink init` implemented (interactive or non-interactive)
- LLM provider configuration supports OpenAI and local backends
- Remaining commands are scaffolded and marked with milestone targets

MVP is considered shippable when:
- Postgres and SQLite connections work
- Chat mode works end-to-end
- SQL safety blocks write operations
- Schema compliance catches unknown identifiers
- Result rendering and export work
- ASCII charts render for time series and top-N outputs
- Session follow-ups work in chat mode
