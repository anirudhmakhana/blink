# blink CLI Reference

This document defines the MVP command surface for `blink`.

## Global Conventions
- Binary name: `blink`
- Runs locally only
- Default behavior is safe-by-default
- Use `--conn <name>` to choose a saved connection when required
- Running `blink` without a subcommand opens the terminal assistant (chat-first workflow)

## Command: `blink init`
Initializes local Blink directories and base config.

### Usage
```bash
blink init
```

### Behavior
- Creates `~/.blink/` if missing
- Creates default config file if missing: `~/.blink/config.json`
- Creates data folders (`schema`, `sessions`, `logs`, `exports`) as needed

### Output
- Confirmation message with created paths

## Command: `blink connect`
Creates or updates a named database connection interactively.

### Usage
```bash
blink connect
blink connect --list
blink connect --non-interactive --name demo-sqlite --type sqlite --file ./demo/sqlite/blink_demo.sqlite
blink connect --non-interactive --name demo-pg --type postgres --url-env DATABASE_URL
```

### Options
- `--list`: list saved connections
- `--name <name>`: connection name for non-interactive mode
- `--type postgres|sqlite`: db type for non-interactive mode
- `--url-env <ENV_VAR>`: postgres URL env var name
- `--url <postgres_url>`: direct postgres URL (discouraged)
- `--file <path>`: sqlite file path
- `--non-interactive`: disable prompts and require complete flags
- `--allow-plaintext-secret`: required with `--non-interactive` if `--url` is used

### Interactive Inputs
- Connection name (`prod`, `staging`, `local`)
- Database type (`postgres`, `sqlite`)
- Credentials:
  - Postgres: environment variable reference (recommended) or direct URL
  - SQLite: path to `.db` file

### Behavior
- Validates connection before saving
- Stores non-secret metadata in `~/.blink/config.json`
- Avoids plaintext secret storage by default

### Notes
- Direct URL mode is allowed but discouraged and explicitly warned

## Command: `blink schema`
Introspects and displays schema metadata for a connection.

### Usage
```bash
blink schema --conn <name>
blink schema --conn <name> --refresh
blink schema --conn <name> --summary
blink schema --conn <name> --summary --include-row-counts
```

### Flags
- `--conn <name>`: required connection name
- `--refresh`: force re-introspection before showing schema
- `--summary`: show compact business-friendly schema summary
- `--include-row-counts`: optional expensive row count estimation

### Behavior
- Caches schema JSON at `~/.blink/schema/<connection>.json`
- Cache includes timestamp
- Uses cached schema if refresh fails

## Command: `blink chat`
Starts interactive analytics chat for a connection.

### Usage
```bash
blink chat --conn <name>
```

### Flags
- `--conn <name>`: required connection name
- `--timeout <seconds>`: query timeout (default from config)
- `--max-rows <n>`: cap result rows (default from config)
- `--yes`: auto-approve SQL in this session

### Chat Slash Commands
- `/schema show summary`
- `/tables list tables`
- `/dashboards`
- `/save <dashboard-id>`
- `/last show last sql`
- `/help`
- `/exit`

### Behavior
- Maintains session context for follow-ups
- Stores session metadata in JSONL files under `~/.blink/sessions/`

## Command: `blink ask`
Runs a one-shot question and exits.

### Usage
```bash
blink ask "<question>" --conn <name> [flags]
```

### Flags
- `--conn <name>`: required connection name
- `--format table|json|csv`: output format (default `table`)
- `--chart auto|line|bar|none`: chart behavior (default `auto`)
- `--yes`: bypass manual SQL approval
- `--timeout <seconds>`: query timeout override
- `--max-rows <n>`: max result rows override

### Behavior
- Classifies query intent
- Selects relevant schema subset
- Generates SQL and shows it before execution (unless policy changes)
- Validates SQL safety and schema compliance
- Executes and renders results
- Prints concise explanation with assumptions

## Command: `blink sessions`
Manages local chat sessions.

### Usage
```bash
blink sessions list
blink sessions resume <id>
blink sessions delete <id>
```

### Behavior
- Lists saved sessions with IDs and timestamps
- Resumes context for follow-up workflows
- Deletes local session history for a specific session ID

## Command: `blink dashboard`
Manages local saved dashboards.

### Usage
```bash
blink dashboard list
blink dashboard serve
blink dashboard serve --port 7357
```

### Behavior
- `list` shows persisted dashboards from `~/.blink/dashboards`
- `serve` starts a local HTTP server for creating, viewing, and running dashboards
- Dashboard widget SQL execution uses existing read-only safety validation

## Optional MVP-Lite Command Group: `blink metric`
Defines reusable metric shorthands per connection.

### Usage
```bash
blink metric add --conn <name>
blink metric list --conn <name>
```

### Behavior
- Stores metric definitions scoped to a connection
- Applies metric definitions during SQL generation

## Safety Rules (Applied by `chat` and `ask`)
- Reject write or admin SQL keywords:
  - `insert`, `update`, `delete`, `drop`, `alter`, `truncate`, `create`
  - `grant`, `revoke`, `vacuum`, `analyze`
- Reject stacked statements (`;`) in MVP
- Enforce default limit for raw select queries
- Enforce timeout and max row constraints

## Exit Behavior (Recommended)
- `0`: success
- `1`: generic runtime error
- `2`: validation or safety rejection
- `3`: connection failure
- `4`: timeout or row limit exceeded

## Examples
```bash
# Connect to postgres via environment variable URL
blink connect

# Refresh and inspect schema
blink schema --conn prod --refresh --summary

# One-shot question with JSON output
blink ask "top 10 countries by paid revenue last month" --conn prod --format json --chart bar

# Interactive session
blink chat --conn prod
```
