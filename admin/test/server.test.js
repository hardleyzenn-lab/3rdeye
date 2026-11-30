import assert from "node:assert/strict";
import { once } from "node:events";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApplication, readConfig } from "../server.js";
import { createAdminSeeder, openDatabase } from "../src/database.js";
import { hashPassword } from "../src/security.js";

test("readConfig validates payment and data import settings", () => {
  assert.equal(readConfig({}).paymentAmount, "77.77");
  assert.equal(readConfig({ PAYMENT_AMOUNT: "77.77" }).paymentCurrency, "USD");
  assert.throws(() => readConfig({ PAYMENT_AMOUNT: "0" }), /PAYMENT_AMOUNT/);
  assert.throws(() => readConfig({ PAYMENT_CURRENCY: "US" }), /PAYMENT_CURRENCY/);
  assert.throws(() => readConfig({ DATA_IMPORT_SECRET: "short" }), /DATA_IMPORT_SECRET/);
});

test("readConfig reads AI provider settings", () => {
  const config = readConfig({
    AI_API_KEY: "test-key",
    AI_API_URL: "https://provider.test/v1/chat/completions",
    AI_MODEL: "test-model"
  });
  assert.equal(config.aiApiKey, "test-key");
  assert.equal(config.aiApiUrl, "https://provider.test/v1/chat/completions");
  assert.equal(config.aiModel, "test-model");
});

test("readConfig selects Groq defaults for a Groq key", () => {
  const config = readConfig({ AI_API_KEY: "gsk_test-key" });
  assert.equal(config.aiApiUrl, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(config.aiModel, "openai/gpt-oss-20b");
});

test("reading generation reports provider status details", async (t) => {
  const { request } = await createHarness(t, {
    aiApiKey: "test-key",
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: "Invalid API key" } })
    })
  });
  const bootstrap = await request("/api/bootstrap");
  const result = await request("/api/readings/generate", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { kind: "zodiac", sign: "Aries" }
  });
  assert.equal(result.response.status, 502);
  assert.match(result.data.error, /provider 401/);
  assert.match(result.data.error, /Invalid API key/);
});

async function createHarness(t, { dataImportSecret = "", nodeEnv = "test", fetchImpl, aiApiKey = "" } = {}) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "extended-reading-test-"));
  const db = openDatabase(path.join(directory, "test.sqlite"));
  const config = {
    nodeEnv,
    paymentAmount: "77.77",
    paymentCurrency: "USD",
    paypalClientId: "test-client",
    paypalClientSecret: "test-secret",
    paypalWebhookId: "test-webhook",
    paypalEnvironment: "sandbox",
    aiApiKey,
    aiApiUrl: "https://provider.test/v1/chat/completions",
    aiModel: "test-model",
    publicAppUrl: "",
    emailMode: "mock",
    adminUsername: "",
    adminEmail: "",
    adminPassword: "",
    dataImportSecret
  };
  const paypal = {
    isConfigured: () => true,
    createOrder: async () => ({ id: "TEST", links: [] }),
    captureOrder: async () => ({ id: "TEST", status: "COMPLETED" }),
    verifyWebhook: async () => ({ verification_status: "SUCCESS" })
  };
  const app = createApplication({ db, config, paypal, fetchImpl });
  const server = app.listen(0);
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  async function request(url, {
    method = "GET",
    cookie = "",
    csrfToken = "",
    headers: extraHeaders = {},
    body
  } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    Object.assign(headers, extraHeaders);
    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const setCookie = response.headers.get("set-cookie");
    const nextCookie = setCookie ? setCookie.split(";")[0] : cookie;
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : null;
    return { response, data, cookie: nextCookie };
  }

  return { db, request };
}

test("admin seeding converts the account with the configured email and keeps its history", async (t) => {
  const { db, request } = await createHarness(t);
  const clientHash = await hashPassword("Client#12");
  const adminHash = await hashPassword("Admin#12345678");
  const client = db.prepare(`
    INSERT INTO users (username, email, password_hash)
    VALUES (?, ?, ?)
  `).run("formerclient", "3rdeyezenn@gmail.com", clientHash);
  const accountId = Number(client.lastInsertRowid);
  db.prepare(`
    INSERT INTO payment_orders (paypal_order_id, status, amount, currency, account_id)
    VALUES (?, 'COMPLETED', '7.77', 'USD', ?)
  `).run("EXISTING-CLIENT-ORDER", accountId);

  createAdminSeeder(db, {
    username: "demo",
    email: "3rdeyezenn@gmail.com",
    passwordHash: adminHash
  });

  const admin = db.prepare("SELECT id, username, email, role, password_hash FROM users WHERE id = ?")
    .get(accountId);
  assert.equal(admin.username, "demo");
  assert.equal(admin.email, "3rdeyezenn@gmail.com");
  assert.equal(admin.role, "admin");
  assert.equal(admin.password_hash, adminHash);
  assert.equal(
    db.prepare("SELECT account_id FROM payment_orders WHERE paypal_order_id = ?")
      .get("EXISTING-CLIENT-ORDER").account_id,
    accountId
  );

  const bootstrap = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { username: "demo", password: "Admin#12345678" }
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.user.role, "admin");
});

test("the mixed app serves the client and admin surfaces", async (t) => {
  const { request } = await createHarness(t);
  const root = await request("/");
  assert.equal(root.response.status, 200);

  const admin = await request("/admin");
  assert.equal(admin.response.status, 200);

  const bootstrap = await request("/api/bootstrap");
  assert.equal(bootstrap.response.status, 200);
  assert.ok(Array.isArray(bootstrap.data.services));
});

test("the data import endpoint is disabled outside production or without a secret", async (t) => {
  const withoutSecret = await createHarness(t);
  const disabled = await withoutSecret.request("/api/admin/data-import", {
    method: "POST",
    body: {}
  });
  assert.equal(disabled.response.status, 404);

  const nonProduction = await createHarness(t, { dataImportSecret: "a".repeat(64) });
  const stillDisabled = await nonProduction.request("/api/admin/data-import", {
    method: "POST",
    body: {}
  });
  assert.equal(stillDisabled.response.status, 404);
});

test("the one-time data importer merges client data without replacing the live admin", async (t) => {
  const secret = "a".repeat(64);
  const { db, request } = await createHarness(t, {
    dataImportSecret: secret,
    nodeEnv: "production"
  });
  const adminHash = await hashPassword("Admin#123");
  const adminResult = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('liveadmin', 'liveadmin@example.com', ?, 'admin')
  `).run(adminHash);
  const sourcePasswordHash = await hashPassword("Client#12");
  const pdf = Buffer.from("%PDF-1.4\n");
  const payload = {
    version: 1,
    users: [{
      id: 1,
      username: "localclient",
      email: "localclient@example.com",
      password_hash: sourcePasswordHash,
      role: "client",
      created_at: "2024-01-01 00:00:00"
    }],
    payment_orders: [{
      paypal_order_id: "LOCAL-ORDER-1",
      capture_id: null,
      status: "COMPLETED",
      amount: "7.77",
      currency: "USD",
      source: "paypal",
      service_id: "automated-extended-reading",
      fulfillment_status: "fulfilled",
      account_id: 1,
      created_at: "2024-01-01 00:00:00",
      completed_at: "2024-01-01 00:00:00"
    }],
    readings: [{
      id: 1,
      account_id: 1,
      payment_order_id: "LOCAL-ORDER-1",
      title: "Saved reading",
      payload: "{\"meta\":{\"title\":\"Saved reading\"}}",
      created_at: "2024-01-01 00:00:00",
      updated_at: "2024-01-01 00:00:00"
    }],
    three_card_readings: [{
      id: 1,
      account_id: 1,
      payload: "{\"category\":\"general\"}",
      created_at: "2024-01-01T00:00:00.000Z"
    }],
    reading_profiles: [],
    reading_attachments: [{
      reading_id: 1,
      filename: "chart.pdf",
      content_type: "application/pdf",
      data: pdf.toString("base64"),
      size_bytes: pdf.length,
      updated_at: "2024-01-01 00:00:00"
    }]
  };

  const unauthorized = await request("/api/admin/data-import", {
    method: "POST",
    body: payload
  });
  assert.equal(unauthorized.response.status, 401);

  const authorizedRequest = {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    body: payload
  };
  const result = await request("/api/admin/data-import", authorizedRequest);
  assert.equal(result.response.status, 201);
  const imported = result.data;
  assert.equal(imported.imported.accounts, 1);
  assert.equal(imported.imported.paymentOrders, 1);
  assert.equal(imported.imported.readings, 1);
  assert.equal(imported.imported.threeCardReadings, 1);
  assert.equal(imported.imported.attachments, 1);

  const admin = db.prepare("SELECT id, role FROM users WHERE username = 'liveadmin'").get();
  assert.equal(admin.id, Number(adminResult.lastInsertRowid));
  assert.equal(admin.role, "admin");
  const client = db.prepare("SELECT id, role FROM users WHERE username = 'localclient'").get();
  assert.equal(client.role, "client");
  assert.notEqual(client.id, payload.users[0].id);
  assert.equal(
    db.prepare("SELECT account_id FROM readings WHERE payment_order_id = 'LOCAL-ORDER-1'").get().account_id,
    client.id
  );
  assert.equal(
    db.prepare("SELECT reading_id FROM reading_attachments").get().reading_id,
    db.prepare("SELECT id FROM readings WHERE payment_order_id = 'LOCAL-ORDER-1'").get().id
  );

  const duplicate = await request("/api/admin/data-import", authorizedRequest);
  assert.equal(duplicate.response.status, 409);

  const anonymous = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "localclient", password: "Client#12" }
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.user.username, "localclient");
});

test("the data importer preserves client history when its email belongs to the admin account", async (t) => {
  const secret = "b".repeat(64);
  const { db, request } = await createHarness(t, {
    dataImportSecret: secret,
    nodeEnv: "production"
  });
  const adminPassword = "Admin#12345678";
  const adminHash = await hashPassword(adminPassword);
  const adminResult = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('demo', 'shared@example.com', ?, 'admin')
  `).run(adminHash);
  const payload = {
    version: 1,
    users: [{
      id: 8,
      username: "convertedclient",
      email: "shared@example.com",
      password_hash: await hashPassword("Client#12"),
      role: "client",
      created_at: "2024-01-01 00:00:00"
    }],
    payment_orders: [{
      paypal_order_id: "CONVERTED-CLIENT-ORDER",
      capture_id: null,
      status: "COMPLETED",
      amount: "7.77",
      currency: "USD",
      source: "paypal",
      service_id: "automated-extended-reading",
      fulfillment_status: "fulfilled",
      account_id: 8,
      created_at: "2024-01-01 00:00:00",
      completed_at: "2024-01-01 00:00:00"
    }],
    readings: [{
      id: 8,
      account_id: 8,
      payment_order_id: "CONVERTED-CLIENT-ORDER",
      title: "Existing client reading",
      payload: "{\"meta\":{\"title\":\"Existing client reading\"}}",
      created_at: "2024-01-01 00:00:00",
      updated_at: "2024-01-01 00:00:00"
    }],
    three_card_readings: [],
    reading_profiles: [],
    reading_attachments: []
  };

  const result = await request("/api/admin/data-import", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    body: payload
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.data.imported.accounts, 0);
  assert.equal(result.data.imported.matchedAccounts, 1);

  const admin = db.prepare("SELECT id, role, password_hash FROM users WHERE id = ?")
    .get(Number(adminResult.lastInsertRowid));
  assert.equal(admin.role, "admin");
  assert.equal(admin.password_hash, adminHash);
  assert.equal(
    db.prepare("SELECT account_id FROM payment_orders WHERE paypal_order_id = 'CONVERTED-CLIENT-ORDER'").get().account_id,
    admin.id
  );
  assert.equal(
    db.prepare("SELECT account_id FROM readings WHERE payment_order_id = 'CONVERTED-CLIENT-ORDER'").get().account_id,
    admin.id
  );

  const anonymous = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "demo", password: adminPassword }
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.user.role, "admin");
});

test("a client demo account can use the login gateway", async (t) => {
  const { db, request } = await createHarness(t);
  const passwordHash = await hashPassword("Demo#123");
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('demo', 'demo@example.com', ?, 'client')
  `).run(passwordHash);

  const bootstrap = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { username: "demo", password: "Demo#123" }
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.user.role, "client");
});

test("an account owner can update username and email with current-password confirmation", async (t) => {
  const { db, request } = await createHarness(t);
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('clientone', 'clientone@example.com', ?, 'client')
  `).run(await hashPassword("Client#12"));
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('clienttwo', 'clienttwo@example.com', ?, 'client')
  `).run(await hashPassword("Other#123"));

  const anonymous = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "clientone", password: "Client#12" }
  });
  assert.equal(login.response.status, 200);
  assert.equal(typeof login.data.csrfToken, "string");

  const currentPassword = "Client#12";
  const wrongPassword = await request("/api/account/profile", {
    method: "PUT",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {
      username: "renamedclient",
      email: "renamed@example.com",
      currentPassword: "Wrong#123"
    }
  });
  assert.equal(wrongPassword.response.status, 403);

  const duplicateUsername = await request("/api/account/profile", {
    method: "PUT",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {
      username: "clienttwo",
      email: "renamed@example.com",
      currentPassword
    }
  });
  assert.equal(duplicateUsername.response.status, 409);

  const duplicateEmail = await request("/api/account/profile", {
    method: "PUT",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {
      username: "renamedclient",
      email: "clienttwo@example.com",
      currentPassword
    }
  });
  assert.equal(duplicateEmail.response.status, 409);

  const update = await request("/api/account/profile", {
    method: "PUT",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {
      username: "  renamedclient  ",
      email: " New@Example.com ",
      currentPassword
    }
  });
  assert.equal(update.response.status, 200);
  assert.equal(update.data.user.username, "renamedclient");
  assert.equal(update.data.user.email, "new@example.com");

  const refreshedSession = await request("/api/bootstrap", { cookie: update.cookie });
  assert.equal(refreshedSession.data.user.username, "renamedclient");
  assert.equal(refreshedSession.data.user.email, "new@example.com");
});

test("only an administrator can reset a client password, and the reset signs out existing sessions", async (t) => {
  const { db, request } = await createHarness(t);
  const adminPassword = "Admin#12345678";
  const clientPassword = "Client#12";
  const adminId = Number(db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('resetadmin', 'resetadmin@example.com', ?, 'admin')
  `).run(await hashPassword(adminPassword)).lastInsertRowid);
  const clientId = Number(db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('resetclient', 'resetclient@example.com', ?, 'client')
  `).run(await hashPassword(clientPassword)).lastInsertRowid);
  db.prepare(`
    INSERT INTO account_recovery_codes (account_id, purpose, code_hash, expires_at)
    VALUES (?, 'password', ?, ?)
  `).run(clientId, "a".repeat(64), Date.now() + 60_000);

  const anonymous = await request("/api/bootstrap");
  const unauthenticatedReset = await request(`/api/admin/clients/${clientId}/password`, {
    method: "PUT",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { password: "Reset#123" }
  });
  assert.equal(unauthenticatedReset.response.status, 403);

  const clientLogin = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "resetclient", password: clientPassword }
  });
  assert.equal(clientLogin.response.status, 200);
  const clientReset = await request(`/api/admin/clients/${clientId}/password`, {
    method: "PUT",
    cookie: clientLogin.cookie,
    csrfToken: clientLogin.data.csrfToken,
    body: { password: "Reset#123" }
  });
  assert.equal(clientReset.response.status, 403);

  const adminBootstrap = await request("/api/bootstrap");
  const adminLogin = await request("/api/auth/login", {
    method: "POST",
    cookie: adminBootstrap.cookie,
    csrfToken: adminBootstrap.data.csrfToken,
    body: { username: "resetadmin", password: adminPassword }
  });
  assert.equal(adminLogin.response.status, 200);

  const invalidPassword = await request(`/api/admin/clients/${clientId}/password`, {
    method: "PUT",
    cookie: adminLogin.cookie,
    csrfToken: adminLogin.data.csrfToken,
    body: { password: "short" }
  });
  assert.equal(invalidPassword.response.status, 400);

  const reset = await request(`/api/admin/clients/${clientId}/password`, {
    method: "PUT",
    cookie: adminLogin.cookie,
    csrfToken: adminLogin.data.csrfToken,
    body: { password: "Reset#123" }
  });
  assert.equal(reset.response.status, 200);
  assert.match(reset.data.message, /existing sessions have been signed out/);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM account_recovery_codes WHERE account_id = ?").get(clientId).count,
    0
  );

  const oldClientSession = await request("/api/bootstrap", { cookie: clientLogin.cookie });
  assert.equal(oldClientSession.data.user, null);
  const oldPasswordLogin = await request("/api/auth/login", {
    method: "POST",
    cookie: oldClientSession.cookie,
    csrfToken: oldClientSession.data.csrfToken,
    body: { username: "resetclient", password: clientPassword }
  });
  assert.equal(oldPasswordLogin.response.status, 401);
  const newPasswordLogin = await request("/api/auth/login", {
    method: "POST",
    cookie: oldClientSession.cookie,
    csrfToken: oldClientSession.data.csrfToken,
    body: { username: "resetclient", password: "Reset#123" }
  });
  assert.equal(newPasswordLogin.response.status, 200);

  const adminTargetReset = await request(`/api/admin/clients/${adminId}/password`, {
    method: "PUT",
    cookie: adminLogin.cookie,
    csrfToken: adminLogin.data.csrfToken,
    body: { password: "Reset#123" }
  });
  assert.equal(adminTargetReset.response.status, 404);
});

test("a client receives their published reader readings separately from saved three-card readings", async (t) => {
  const { db, request } = await createHarness(t);
  const passwordHash = await hashPassword("Client#12");
  const insertedUser = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('readerclient', 'readerclient@example.com', ?, 'client')
  `).run(passwordHash);
  const accountId = Number(insertedUser.lastInsertRowid);

  db.prepare(`
    INSERT INTO payment_orders
      (paypal_order_id, status, amount, currency, service_id, account_id)
    VALUES ('CLIENT-ORDER-1', 'COMPLETED', '7.77', 'USD', 'automated-extended-reading', ?)
  `).run(accountId);
  db.prepare(`
    INSERT INTO readings (account_id, payment_order_id, title, payload)
    VALUES (?, 'CLIENT-ORDER-1', 'Published reading', ?)
  `).run(accountId, JSON.stringify({
    client: { name: "Reader Client", sun: "Aries" },
    meta: { title: "Published reading", question: "What should I focus on?" },
    media: {},
    spreadName: "3-Card",
    slots: [{ position: "Past", cardName: "The Star", meaning: "Keep faith." }]
  }));
  db.prepare(`
    INSERT INTO three_card_readings (account_id, payload)
    VALUES (?, ?)
  `).run(accountId, JSON.stringify({
    category: "general",
    cards: [{ name: "The Sun", image: "" }],
    ai_summary: "A positive outlook."
  }));

  const anonymous = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "readerclient", password: "Client#12" }
  });
  assert.equal(login.response.status, 200);

  const result = await request("/api/readings", { cookie: login.cookie });
  assert.equal(result.response.status, 200);
  const readerReading = result.data.readings.find((reading) => reading.isReaderReading);
  const savedReading = result.data.readings.find((reading) => reading.isThreeCardReading);
  assert.equal(readerReading.meta.title, "Published reading");
  assert.equal(readerReading.slots[0].meaning, "Keep faith.");
  assert.equal(savedReading.ai_summary, "A positive outlook.");
});
