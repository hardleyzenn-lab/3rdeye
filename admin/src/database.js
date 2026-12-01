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

    CREATE TABLE IF NOT EXISTS paypal_subscription_enrollments (
      custom_id TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subscription_id TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS paypal_subscriptions (
      subscription_id TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      custom_id TEXT NOT NULL UNIQUE REFERENCES paypal_subscription_enrollments(custom_id),
      plan_id TEXT NOT NULL,
      status TEXT NOT NULL,
      next_billing_time TEXT,
      source TEXT NOT NULL DEFAULT 'paypal' CHECK (source IN ('paypal', 'promo')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subscription_billing_events (
      transaction_id TEXT PRIMARY KEY,
      subscription_id TEXT NOT NULL REFERENCES paypal_subscriptions(subscription_id),
      amount TEXT NOT NULL,
      currency TEXT NOT NULL,
      billing_time TEXT NOT NULL,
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
      reading_credit_type TEXT NOT NULL DEFAULT 'standard'
        CHECK (reading_credit_type IN ('standard', 'ten_card')),
      account_id INTEGER REFERENCES users(id),
      subscription_id TEXT REFERENCES paypal_subscriptions(subscription_id),
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS signup_codes (
      code_hash TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      redeemed_at TEXT,
      redeemed_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS subscription_promo_codes (
      code_hash TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      redeemed_at TEXT,
      redeemed_by INTEGER UNIQUE REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS service_promo_codes (
      code_hash TEXT PRIMARY KEY,
      service_id TEXT NOT NULL,
      unlimited_reading_access INTEGER NOT NULL DEFAULT 0
        CHECK (unlimited_reading_access IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      redeemed_at TEXT,
      redeemed_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS service_promo_code_redemptions (
      code_hash TEXT NOT NULL REFERENCES service_promo_codes(code_hash) ON DELETE CASCADE,
      account_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      redeemed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (code_hash, account_id)
    );
    CREATE INDEX IF NOT EXISTS service_promo_code_redemptions_account
      ON service_promo_code_redemptions(account_id, code_hash);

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
  if (!paymentColumns.some((column) => column.name === "subscription_id")) {
    db.exec(`
      ALTER TABLE payment_orders
      ADD COLUMN subscription_id TEXT REFERENCES paypal_subscriptions(subscription_id)
    `);
  }
  if (!paymentColumns.some((column) => column.name === "expires_at")) {
    db.exec("ALTER TABLE payment_orders ADD COLUMN expires_at TEXT");
  }
  if (!paymentColumns.some((column) => column.name === "reading_credit_type")) {
    db.exec(`
      ALTER TABLE payment_orders
      ADD COLUMN reading_credit_type TEXT NOT NULL DEFAULT 'standard'
      CHECK (reading_credit_type IN ('standard', 'ten_card'))
    `);
  }
  const subscriptionColumns = db.pragma("table_info(paypal_subscriptions)");
  if (!subscriptionColumns.some((column) => column.name === "source")) {
    db.exec(`
      ALTER TABLE paypal_subscriptions
      ADD COLUMN source TEXT NOT NULL DEFAULT 'paypal'
      CHECK (source IN ('paypal', 'promo'))
    `);
  }
  const servicePromoCodeColumns = db.pragma("table_info(service_promo_codes)");
  if (!servicePromoCodeColumns.some((column) => column.name === "unlimited_reading_access")) {
    db.exec(`
      ALTER TABLE service_promo_codes
      ADD COLUMN unlimited_reading_access INTEGER NOT NULL DEFAULT 0
      CHECK (unlimited_reading_access IN (0, 1))
    `);
  }

  const promoCodeHashes = [
    "9b167a4887a12ba12d3ecfabfc04f25e4719b17f246fa3c032d6069e4491b7b7",
    "4a33e66aead291a7ebe61dba51e6cb98405a6b7d7fdd0df86e91762048e4116e",
    "4389e729ee5023a752f58b187cc243a27a31e100336fb06a8deca4b27f31811f",
    "da64b094026e80994a2f6c994d1cad22fde8125290b4cc1619592d65fc85f228",
    "179daca578877ec484e7e92819b6bd25431b0a48921bba41b071b48a190dda10"
  ];
  const insertPromoCode = db.prepare("INSERT OR IGNORE INTO subscription_promo_codes (code_hash) VALUES (?)");
  for (const codeHash of promoCodeHashes) insertPromoCode.run(codeHash);

  const unlimitedAutomatedReadingCodeHash = "55e9c48f6ba4833377b2b36804ba7a7da87205c7652861a2c8b0e8b3e83b5bfb";
  const servicePromoCodeHashes = {
    "automated-extended-reading": [
      unlimitedAutomatedReadingCodeHash,
      "fcecb3c94fc140d2d38a5540ec044c1d5a7fc0927f3c3b5f2b9d0bf74fdf21c1",
      "60f947b6a2573fb41dc0751a8677946ec6d1ec6b27249f1edb7dfabb59dadd37",
      "39a3fb72bcbd5bafe8aec611ec4f8c0d15506ad48ad0ffd46606065c437893ba",
      "2787adefb9820b3bb046eb2c743cc87ebf4bfffcade4fb0b6cd6761d6eb1e830"
    ],
    "live-chat": [
      "c14802e8cbb9ac62423168c0287ab3fc9fb6e88fb784e197a7a00f8181e2a743",
      "addfc90c31e6fadeba8e34e94faa7cf1dc0a0b48f91c70eac79ecdc885a34bbd",
      "2072b72ee11359052e2e2ba0ef1a9085940d19823b596598f0dfaa0c3656c5f2",
      "7763a039f8d7bc0415f061d1c5a68bea08d291ce41cc0ee1dc9180b9839d83a0",
      "91918934eadf8a1e7c73df07767796cdf08a655c90b782a737638c6a481bd58f"
    ],
    "live-chat-extended-reading": [
      "90fc38840685a8928270c5e6d603be18981bb3a670c7e10875c17502e3333a82",
      "11a44f4a9be17087471f3e0eae59c8fd664f9ce58a755dbe74ed9be5298d484e",
      "1b962820129995cd558cf708de2837fe0443600fc235af7c89b2cc60dd0ea626",
      "88a65c5b6de690ea706cc5866d56abc3b34264ce3b9d56642e7217bc89c9f42f",
      "ed5cc4cbc32390314c7b2a199082572845160ebb3495648f706f242522510ce7"
    ],
    "recorded-live-presentation": [
      "27e574aa2bffa81db33db320d3a32538205a74cc82667556701aebf122bd86b0",
      "08439fbf0bb29abb86708471b2de6f9a65b2e263d232209eaffd791f238d9bb4",
      "39797ebed5956471f072661c6fd93a4a9497cd33918e2b30cc42331e9ddbf4bf",
      "d7f8522ce3f01247beee50a6813c639f836bf31a393b80e06f9c184902e79cde",
      "9ebed5f0a57484a3b81696e5c47f6a98f47830173eba9eaa5c4c4e171bb555ee"
    ],
    "live-reader": [
      "13bc600d1a6db32dfe39d6feb37dec69b50334ee40ef0f7be118b8716150a695",
      "e3ffbc71bdcc2f46ef8e6a9d1b2d104e3afa1262acc41c1cf0b5b1c333182c23",
      "bef1c2e87c0cd23dcc21822f0cc12b11cf61097d425f7c401e13bd8757057e85",
      "7a76ea6f5ccab1f9ef8e0954c09999d7a238a33f2c7705689897c5b851d2f03b",
      "af5d648960c1925c23f7ca8b853704ddb7dab9027f9f2ad2bb684cc4c88e4842"
    ]
  };
  const insertServicePromoCode = db.prepare(
    "INSERT OR IGNORE INTO service_promo_codes (service_id, code_hash) VALUES (?, ?)"
  );
  for (const [serviceId, codeHashes] of Object.entries(servicePromoCodeHashes)) {
    for (const codeHash of codeHashes) insertServicePromoCode.run(serviceId, codeHash);
  }
  db.prepare(`
    UPDATE service_promo_codes
    SET unlimited_reading_access = 1
    WHERE code_hash = ? AND service_id = 'automated-extended-reading'
  `).run(unlimitedAutomatedReadingCodeHash);
  db.prepare(`
    INSERT OR IGNORE INTO service_promo_code_redemptions (code_hash, account_id, redeemed_at)
    SELECT code_hash, redeemed_by, COALESCE(redeemed_at, created_at)
    FROM service_promo_codes
    WHERE service_id = 'automated-extended-reading'
      AND unlimited_reading_access = 1
      AND redeemed_by IS NOT NULL
  `).run();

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
