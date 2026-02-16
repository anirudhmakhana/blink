# Demo Setup

This folder contains local demo assets for showcasing Blink with realistic startup analytics data.

## Option A: SQLite (Fastest)
1. Seed demo DB:
```bash
npm run demo:sqlite:seed
```
2. Add connection:
```bash
npm run dev -- connect --non-interactive --name demo-sqlite --type sqlite --file ./demo/sqlite/blink_demo.sqlite
```
3. List connections:
```bash
npm run dev -- connect --list
```

## Option B: Postgres via Docker
1. Start Postgres:
```bash
docker compose -f demo/postgres/docker-compose.yml up -d
```
2. Export URL:
```bash
export BLINK_DEMO_POSTGRES_URL=postgresql://blink:blink@localhost:5433/blink_demo
```
3. Add connection:
```bash
npm run dev -- connect --non-interactive --name demo-pg --type postgres --url-env BLINK_DEMO_POSTGRES_URL
```

## SQL Showcase
Use `demo/sql/showcase_queries.sql` to validate data quickly in SQLite/Postgres clients and for future `blink ask/chat` demos.
