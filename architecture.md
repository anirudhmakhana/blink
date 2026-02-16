# blink Architecture

## Goals
- Local-first analytics copilot with safe SQL execution
- Founder-friendly interaction with transparent SQL
- Fast answers using schema caching and table selection
- Strictly read-only behavior in MVP

## Design Principles
- Safety before convenience
- Explicit trust cues (show SQL, show assumptions, show tables)
- Minimal context to LLM (only relevant schema subset)
- Clear module boundaries and replaceable providers

## High-Level System
```text
CLI
  -> Config + Connection Store
  -> Schema Introspector + Cache
  -> Planner (Intent + Table Selection)
  -> SQL Generator (Dialect-aware)
  -> Validator (Safety + Schema Compliance)
  -> Execution Engine (DB Adapter)
  -> Renderer (Table/Chart/Explanation/Export)
  -> Session Store (chat mode)
  -> Local Logging/Telemetry
```

## Module Boundaries

### 1) CLI Layer
Responsibilities:
- Parse commands and flags
- Route command execution
- Render terminal output

Key commands:
- `init`, `connect`, `schema`, `chat`, `ask`, `sessions`

### 2) Config and Connection Store
Responsibilities:
- Manage `~/.blink/config.json`
- Store connection metadata only
- Resolve secrets from environment variables

Constraints:
- No plaintext secret storage by default

### 3) DB Adapter Interface
Responsibilities:
- Standardize query/introspection behavior per database
- Isolate dialect and driver details

MVP implementations:
- `PostgresAdapter`
- `SqliteAdapter`

Interface sketch:
```ts
interface DbAdapter {
  testConnection(input: ConnectionConfig): Promise<void>;
  introspectSchema(): Promise<SchemaSnapshot>;
  executeReadOnly(sql: string, opts: ExecOptions): Promise<QueryResult>;
  dialect(): "postgres" | "sqlite";
}
```

### 4) Schema Introspector and Cache
Responsibilities:
- Pull tables, columns, types, PK, FK, optional indexes
- Persist schema cache at `~/.blink/schema/<conn>.json`
- Attach cache timestamp and source metadata

Failure mode:
- On refresh failure, use last known cache with warning

### 5) Planner (Intent + Table Selection)
Responsibilities:
- Infer intent type (time series, breakdown, funnel-ish, cohort-ish, top-N)
- Select smallest relevant schema subset
- Ask clarification when confidence is low

Output:
```ts
type Plan = {
  intent: IntentType;
  tables: string[];
  columnsByTable: Record<string, string[]>;
  assumptions: string[];
  needsClarification: boolean;
};
```

### 6) SQL Generator
Responsibilities:
- Build dialect-correct SQL from question + plan + schema subset + metric glossary
- Keep SQL readable and traceable

Rules:
- Prefer explicit columns
- Apply implied time filters
- Use limits for large raw results

### 7) Validator and Guardrails
Responsibilities:
- Enforce read-only policy
- Block disallowed keywords and stacked statements
- Validate table/column references against schema cache
- Add or enforce row limits, timeout, and max rows

Order:
1. Syntax policy checks
2. Statement class checks
3. Schema compliance checks
4. Execution constraints injection

### 8) Execution Engine
Responsibilities:
- Execute validated SQL through adapter
- Capture execution metadata (duration, row count, errors)
- Normalize error classes for user-facing messages

Error categories:
- Connection issues
- Permission issues
- Unknown identifiers
- Timeout or row cap exceeded

### 9) Renderer
Responsibilities:
- Render terminal table output
- Render ASCII charts (`line`, `bar`, `auto`, `none`)
- Produce grounded explanation bullets (no fabricated values)
- Export deterministic `csv` and `json`

### 10) Session Manager
Responsibilities:
- Persist chat sessions as JSONL
- Store questions, generated SQL, selected schema subset, metadata
- Avoid storing full datasets by default

Commands:
- `sessions list`, `sessions resume`, `sessions delete`

### 11) Metric Glossary (MVP-lite)
Responsibilities:
- Store shorthand metric definitions scoped per connection
- Inject metric definitions into planning and generation

## Local Storage Layout
```text
~/.blink/
  config.json
  schema/
    <connection>.json
  sessions/
    <session-id>.jsonl
  logs/
    blink.log
  exports/
```

## Main Runtime Flows

### Flow A: Connect
1. User runs `blink connect`
2. CLI collects connection details
3. Adapter tests connectivity
4. Config store writes non-secret metadata

### Flow B: Schema Refresh
1. User runs `blink schema --conn <name> --refresh`
2. Adapter introspects metadata
3. Cache is persisted with timestamp
4. Summary renderer prints business-friendly overview

### Flow C: One-Shot Ask
1. Input question and flags
2. Planner infers intent and table subset
3. SQL generator creates query
4. Validator checks safety and schema compliance
5. SQL approval gate (unless `--yes`)
6. Execution engine runs query
7. Renderer prints table/chart/explanation

### Flow D: Chat Follow-Up
1. Session starts with `chat --conn`
2. Session state accumulates context and last SQL
3. Follow-up question references prior context
4. Pipeline repeats with session-aware planning
5. Session metadata is appended to JSONL

## LLM Provider Interface
Provider must be swappable and isolated from business logic.

Interface sketch:
```ts
interface LlmProvider {
  complete(input: PromptInput): Promise<PromptOutput>;
}
```

Provider contract:
- No direct DB access
- Receives minimized schema subset only
- Returns structured outputs for planner and SQL generator stages

## Security and Privacy Controls
- Local execution only
- Env var secret support in MVP
- Redacted local logs by default
- Optional query logging disable switch
- No dataset persistence unless user exports

## Test Strategy
Minimum required tests:
- SQL validator policy tests
- Schema introspection tests (postgres + sqlite fixtures)
- Command parsing tests
- Prompt output parsing tests
- Execution engine error normalization tests

## Extension Path
- MySQL adapter in v1.1
- OS keychain secret integration
- Browser chart output (`blink viz`)
- Optional stacked statements under explicit opt-in policy
