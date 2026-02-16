import { mkdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function parseArgs(argv) {
  const dbFlagIndex = argv.findIndex((arg) => arg === "--db");
  if (dbFlagIndex >= 0 && argv[dbFlagIndex + 1]) {
    return { dbPath: argv[dbFlagIndex + 1] };
  }
  return { dbPath: process.env.DEMO_DB_PATH ?? "./demo/sqlite/blink_demo.sqlite" };
}

async function main() {
  const { dbPath } = parseArgs(process.argv.slice(2));
  const absolutePath = path.resolve(dbPath);
  await mkdir(path.dirname(absolutePath), { recursive: true });

  const db = new DatabaseSync(absolutePath);
  try {
    db.exec(`
      PRAGMA journal_mode = WAL;
      DROP TABLE IF EXISTS events;
      DROP TABLE IF EXISTS orders;
      DROP TABLE IF EXISTS users;

      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        country TEXT NOT NULL,
        plan TEXT NOT NULL,
        signed_up_at TEXT NOT NULL
      );

      CREATE TABLE orders (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        amount_cents INTEGER NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE events (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        event_name TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );
    `);

    const insertUser = db.prepare(`
      INSERT INTO users (id, email, country, plan, signed_up_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const insertOrder = db.prepare(`
      INSERT INTO orders (id, user_id, amount_cents, status, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const insertEvent = db.prepare(`
      INSERT INTO events (id, user_id, event_name, occurred_at)
      VALUES (?, ?, ?, ?)
    `);

    const users = [
      [1, "ada@example.com", "US", "starter", "2025-11-01T10:15:00Z"],
      [2, "ben@example.com", "TH", "pro", "2025-11-03T12:20:00Z"],
      [3, "cora@example.com", "IN", "starter", "2025-11-05T08:00:00Z"],
      [4, "dev@example.com", "US", "enterprise", "2025-11-07T14:35:00Z"],
      [5, "ema@example.com", "BR", "pro", "2025-11-10T16:10:00Z"],
      [6, "finn@example.com", "TH", "starter", "2025-11-12T09:50:00Z"],
      [7, "gia@example.com", "US", "pro", "2025-11-15T13:00:00Z"],
      [8, "hiro@example.com", "JP", "starter", "2025-11-20T11:40:00Z"]
    ];

    const orders = [
      [1, 1, 9900, "paid", "2025-12-01T03:10:00Z"],
      [2, 2, 14900, "paid", "2025-12-02T07:40:00Z"],
      [3, 3, 9900, "failed", "2025-12-03T19:22:00Z"],
      [4, 4, 49900, "paid", "2025-12-04T05:55:00Z"],
      [5, 5, 14900, "paid", "2025-12-06T15:12:00Z"],
      [6, 6, 9900, "refunded", "2025-12-08T21:41:00Z"],
      [7, 7, 14900, "paid", "2025-12-09T10:08:00Z"],
      [8, 2, 14900, "paid", "2025-12-10T18:30:00Z"],
      [9, 8, 9900, "paid", "2025-12-11T22:10:00Z"],
      [10, 1, 9900, "paid", "2025-12-12T06:05:00Z"],
      [11, 5, 14900, "paid", "2025-12-13T12:00:00Z"],
      [12, 4, 49900, "paid", "2025-12-14T01:27:00Z"]
    ];

    const events = [
      [1, 1, "app_opened", "2025-12-01T03:00:00Z"],
      [2, 2, "app_opened", "2025-12-01T03:05:00Z"],
      [3, 2, "checkout_started", "2025-12-02T07:20:00Z"],
      [4, 4, "checkout_started", "2025-12-04T05:30:00Z"],
      [5, 4, "paid_order", "2025-12-04T05:55:00Z"],
      [6, 5, "paid_order", "2025-12-06T15:12:00Z"],
      [7, 7, "paid_order", "2025-12-09T10:08:00Z"],
      [8, 8, "paid_order", "2025-12-11T22:10:00Z"],
      [9, 1, "paid_order", "2025-12-12T06:05:00Z"],
      [10, 4, "paid_order", "2025-12-14T01:27:00Z"]
    ];

    db.exec("BEGIN");
    try {
      for (const row of users) insertUser.run(...row);
      for (const row of orders) insertOrder.run(...row);
      for (const row of events) insertEvent.run(...row);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    console.log(`Seeded SQLite demo database at ${absolutePath}`);
    console.log("Tables: users, orders, events");
  } finally {
    db.close();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Failed to seed SQLite demo data: ${message}`);
  process.exitCode = 1;
});
