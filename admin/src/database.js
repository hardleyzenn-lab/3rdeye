import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export function openDatabase(databasePath) {
  const resolvedPath = path.resolve(databasePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  const db = new Database(resolvedPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_orders (
      paypal_order_id TEXT PRIMARY KEY,
      capture_id TEXT UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('CREATED', 'COMPLETED')),
      amount TEXT NOT NULL,
      currency TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'paypal' CHECK (source IN ('paypal', 'admin_credit')),
      service_id TEXT NOT NULL DEFAULT 'automated-extended-reading',
      fulfillment_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (fulfillment_status IN ('pending', 'in_progress', 'fulfilled')),
      account_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS signup_codes (
      code_hash TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      redeemed_at TEXT,
      redeemed_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payment_order_id TEXT NOT NULL UNIQUE REFERENCES payment_orders(paypal_order_id),
      title TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS three_card_readings (
      id INTEGER PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS reading_profiles (
      account_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      date_of_birth TEXT NOT NULL,
      full_birth_name TEXT NOT NULL DEFAULT '',
      married_name TEXT NOT NULL DEFAULT '',
      birth_time TEXT NOT NULL,
      location TEXT NOT NULL,
      location_id TEXT NOT NULL,
      location_latitude REAL NOT NULL,
      location_longitude REAL NOT NULL,
      consent INTEGER NOT NULL CHECK (consent IN (0, 1)),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reading_attachments (
      reading_id INTEGER PRIMARY KEY REFERENCES readings(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL CHECK (content_type = 'application/pdf'),
      data BLOB NOT NULL,
      size_bytes INTEGER NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      csrf_token TEXT NOT NULL,
      account_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS account_recovery_codes (
      account_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('username', 'password')),
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (account_id, purpose)
    );

    CREATE TABLE IF NOT EXISTS account_help_requests (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      last_reading_date TEXT,
      reading_topic TEXT,
      response_email TEXT NOT NULL COLLATE NOCASE,
      status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'reviewing', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS data_import_guard (
      import_key TEXT PRIMARY KEY CHECK (import_key = 'demo-data'),
      imported_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS payment_orders_account_status
      ON payment_orders(account_id, status);
    CREATE INDEX IF NOT EXISTS readings_account
      ON readings(account_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS three_card_readings_account
      ON three_card_readings(account_id, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS account_help_requests_status
      ON account_help_requests(status, created_at DESC);
  `);

  const paymentColumns = db.pragma("table_info(payment_orders)");
  if (!paymentColumns.some((column) => column.name === "source")) {
    db.exec(`
      ALTER TABLE payment_orders
      ADD COLUMN source TEXT NOT NULL DEFAULT 'paypal'
      CHECK (source IN ('paypal', 'admin_credit'))
    `);
  }
  if (!paymentColumns.some((column) => column.name === "service_id")) {
    db.exec(`
      ALTER TABLE payment_orders
      ADD COLUMN service_id TEXT NOT NULL DEFAULT 'automated-extended-reading'
    `);
  }
  if (!paymentColumns.some((column) => column.name === "fulfillment_status")) {
    db.exec(`
      ALTER TABLE payment_orders
      ADD COLUMN fulfillment_status TEXT NOT NULL DEFAULT 'pending'
      CHECK (fulfillment_status IN ('pending', 'in_progress', 'fulfilled'))
    `);
  }

  return db;
}

export function createAdminSeeder(db, { username, email, passwordHash }) {
  if (!username || !email || !passwordHash) {
    throw new Error("Admin username, email, and password are required.");
  }

  const existingByUsername = db.prepare(
    "SELECT id, email, role FROM users WHERE username = ? COLLATE NOCASE"
  ).get(username);
  const existingByEmail = db.prepare(
    "SELECT id, email, role FROM users WHERE email = ? COLLATE NOCASE"
  ).get(email);

  if (
    existingByUsername
    && existingByEmail
    && existingByUsername.id !== existingByEmail.id
  ) {
    throw new Error("ADMIN_USERNAME or ADMIN_EMAIL is already assigned to another account.");
  }

  if (existingByUsername?.role !== undefined && existingByUsername.role !== "admin") {
    throw new Error("ADMIN_USERNAME is already assigned to a client account.");
  }
  if (existingByEmail?.role !== undefined && existingByEmail.role !== "admin") {
    throw new Error("ADMIN_EMAIL is already assigned to a client account.");
  }

  const existing = existingByUsername || existingByEmail;
  if (existing) {
    db.prepare(`
      UPDATE users
      SET username = ?, email = ?, password_hash = ?, role = 'admin'
      WHERE id = ?
    `).run(username, email, passwordHash, existing.id);
    return;
  }

  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES (?, ?, ?, 'admin')
  `).run(username, email, passwordHash);
}

export function createDemoClientSeeder(db, { username, email, passwordHash }) {
  if (!username || !email || !passwordHash) {
    throw new Error("Demo client username, email, and password are required.");
  }

  const existingByUsername = db.prepare(
    "SELECT id, role FROM users WHERE username = ? COLLATE NOCASE"
  ).get(username);
  const existingByEmail = db.prepare(
    "SELECT id, role FROM users WHERE email = ? COLLATE NOCASE"
  ).get(email);

  if (existingByUsername || existingByEmail) {
    if (
      !existingByUsername
      || !existingByEmail
      || existingByUsername.id !== existingByEmail.id
      || existingByUsername.role !== "client"
    ) {
      throw new Error("DEMO_CLIENT_USERNAME or DEMO_CLIENT_EMAIL is already assigned to another account.");
    }

    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(passwordHash, existingByUsername.id);
    return;
  }

  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES (?, ?, ?, 'client')
  `).run(username, email, passwordHash);
}
