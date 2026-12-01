import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import Database from "better-sqlite3";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApplication, readConfig } from "../server.js";
import { createAdminSeeder, openDatabase } from "../src/database.js";
import { hashPassword } from "../src/security.js";

test("readConfig validates payment and data import settings", () => {
  assert.equal(readConfig({}).paymentCurrency, "USD");
  assert.equal(readConfig({}).paypalSubscriptionPlanId, "");
  assert.equal(
    readConfig({ PAYPAL_ENV: "live" }).paypalSubscriptionPlanId,
    "P-14D21301WN7748233NMG2EBY"
  );
  assert.throws(() => readConfig({ PAYMENT_CURRENCY: "US" }), /PAYMENT_CURRENCY/);
  assert.throws(() => readConfig({ PAYPAL_SUBSCRIPTION_PLAN_ID: "not-a-plan" }), /PAYPAL_SUBSCRIPTION_PLAN_ID/);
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

test("readConfig allows the AI tarot meanings file to use persistent storage", () => {
  const config = readConfig({ AI_TAROT_MEANINGS_PATH: "data/AI Tarot Meanings.json" });
  assert.ok(config.aiTarotMeaningsPath.endsWith(path.join("data", "AI Tarot Meanings.json")));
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

test("layout reading generation sends enriched card context to the AI provider", async (t) => {
  let providerRequest;
  let providerCallCount = 0;
  const { db, request, aiTarotMeaningsPath } = await createHarness(t, {
    aiApiKey: "test-key",
    fetchImpl: async (_url, options) => {
      providerCallCount += 1;
      providerRequest = JSON.parse(options.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify([{
                card_name: "The Fool",
                ai_summary: "A curious beginning invites a thoughtful leap into new possibilities."
              }])
            }
          }]
        })
      };
    }
  });
  const passwordHash = await hashPassword("Client#12");
  const insertedUser = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('extendedclient', 'extendedclient@example.com', ?, 'client')
  `).run(passwordHash);
  const accountId = Number(insertedUser.lastInsertRowid);
  const bootstrap = await request("/api/bootstrap");
  const anonymousReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { kind: "layout_spread" }
  });
  assert.equal(anonymousReading.response.status, 403);

  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { username: "extendedclient", password: "Client#12" }
  });
  assert.equal(login.response.status, 200);
  const layoutBody = {
    kind: "layout_spread",
    layoutName: "3-Card Quick Spread",
    cards: [{
      position: "Card 1",
      positionTitle: "Who / What",
      positionDescription: "Identifies the central subject.",
      cardName: "The Fool",
      cardMeaning: "A fresh beginning.",
      positionMeaning: "The explorer.",
      sources: {
        pipMeaning: { archetype: "The explorer", number_meaning: "Potential" },
        pipCard: null,
        tarotSummary: { general: "A new journey." },
        symbolism: { visual_symbols: ["cliff", "white rose"] },
        positionGuidance: {
          how_it_crosses: "PRIVATE POSITION GUIDANCE",
          cross_talks: ["PRIVATE CROSS-TALK GUIDANCE"]
        }
      }
    }]
  };
  const noCredit = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: layoutBody
  });
  assert.equal(noCredit.response.status, 402);

  db.prepare(`
    INSERT INTO payment_orders
      (paypal_order_id, status, amount, currency, service_id, account_id)
    VALUES ('EXTENDED-READING-CREDIT', 'COMPLETED', '3.69', 'USD', 'automated-extended-reading', ?)
  `).run(accountId);
  const accountBefore = await request("/api/readings", { cookie: login.cookie });
  assert.equal(accountBefore.data.availableReadingCredits, 1);

  const result = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: layoutBody
  });

  assert.equal(result.response.status, 200);
  assert.equal(
    result.data.cardSummaries[0].ai_summary,
    "A curious beginning invites a thoughtful leap into new possibilities."
  );
  assert.equal(
    result.data.savedReading.slots[0].aiSummary,
    "A curious beginning invites a thoughtful leap into new possibilities."
  );
  assert.equal(result.data.savedReading.meta.summary, undefined);
  assert.equal(result.data.savedReading.slots[0].positionDescription, "Identifies the central subject.");
  assert.match(result.data.savedReading.slots[0].cardMeaning, /The spark of potential standing at the precipice/);
  assert.equal(result.data.savedReading.slots[0].positionMeaning, "The explorer.");
  assert.doesNotMatch(result.data.savedReading.slots[0].meaning, /Identifies the central subject/);
  assert.equal(result.data.availableReadingCredits, 0);
  assert.equal(providerRequest.model, "test-model");
  const prompt = providerRequest.messages[0].content;
  assert.match(prompt, /The Fool/);
  assert.match(prompt, /The spark of potential standing at the precipice/);
  assert.doesNotMatch(prompt, /A fresh beginning\./);
  assert.match(prompt, /number_meaning/);
  assert.match(prompt, /visual_symbols/);
  assert.match(prompt, /standalone tarot definition/);
  assert.doesNotMatch(prompt, /PRIVATE CROSS-TALK GUIDANCE/);
  assert.doesNotMatch(prompt, /Identifies the central subject/);
  assert.doesNotMatch(JSON.stringify(result.data.savedReading), /PRIVATE CROSS-TALK GUIDANCE/);

  const savedDefinitions = await request("/api/tarot/ai-meanings", { cookie: login.cookie });
  assert.equal(savedDefinitions.response.status, 200);
  assert.equal(savedDefinitions.data.meanings[0].card_name, "The Fool");
  assert.equal(
    savedDefinitions.data.meanings[0].ai_summary,
    "A curious beginning invites a thoughtful leap into new possibilities."
  );
  assert.equal(
    JSON.parse(readFileSync(aiTarotMeaningsPath, "utf8"))[0].card_name,
    "The Fool"
  );

  const accountAfter = await request("/api/readings", { cookie: login.cookie });
  assert.equal(accountAfter.data.availableReadingCredits, 0);
  assert.equal(
    accountAfter.data.readings.find((reading) => reading.paymentOrderId === "EXTENDED-READING-CREDIT").slots[0].aiSummary,
    "A curious beginning invites a thoughtful leap into new possibilities."
  );
  assert.equal(
    db.prepare("SELECT fulfillment_status FROM payment_orders WHERE paypal_order_id = ?")
      .get("EXTENDED-READING-CREDIT").fulfillment_status,
    "fulfilled"
  );

  const reusedCredit = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: layoutBody
  });
  assert.equal(reusedCredit.response.status, 402);

  db.prepare(`
    INSERT INTO payment_orders
      (paypal_order_id, status, amount, currency, service_id, account_id)
    VALUES ('EXTENDED-READING-CREDIT-2', 'COMPLETED', '3.69', 'USD', 'automated-extended-reading', ?)
  `).run(accountId);
  const cachedDefinitionReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: layoutBody
  });
  assert.equal(cachedDefinitionReading.response.status, 200);
  assert.equal(providerCallCount, 1);
  assert.equal(
    cachedDefinitionReading.data.cardSummaries[0].ai_summary,
    "A curious beginning invites a thoughtful leap into new possibilities."
  );

  const tooManyCards = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {
      kind: "layout_spread",
      layoutName: "Too many cards",
      cards: Array.from({ length: 11 }, () => ({}))
    }
  });
  assert.equal(tooManyCards.response.status, 400);
});

test("10-card readings require and consume a separate purchased credit", async (t) => {
  const { db, request } = await createHarness(t, {
    aiApiKey: "test-key",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify([{
              card_name: "The Fool",
              ai_summary: "An openhearted beginning."
            }])
          }
        }]
      })
    })
  });
  const passwordHash = await hashPassword("Client#12");
  const insertedUser = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('tencardclient', 'ten-card@example.com', ?, 'client')
  `).run(passwordHash);
  const accountId = Number(insertedUser.lastInsertRowid);
  const bootstrap = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { username: "tencardclient", password: "Client#12" }
  });
  db.prepare(`
    UPDATE service_promo_codes
    SET redeemed_by = ?, redeemed_at = ?
    WHERE code_hash = ?
  `).run(
    accountId,
    new Date().toISOString(),
    "55e9c48f6ba4833377b2b36804ba7a7da87205c7652861a2c8b0e8b3e83b5bfb"
  );

  const tenCardLayout = {
    kind: "layout_spread",
    layoutName: "10-Card Deep Exploration Spread",
    cards: Array.from({ length: 10 }, (_, index) => ({
      position: `Card ${index + 1}`,
      positionTitle: `Position ${index + 1}`,
      cardName: "The Fool",
      cardMeaning: "A fresh beginning.",
      positionMeaning: "Reflect on the next step.",
      sources: {}
    }))
  };
  const lockedReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: tenCardLayout
  });
  assert.equal(lockedReading.response.status, 402);

  const invalidTypeOrder = await request("/api/paypal/orders", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: { serviceId: "live-chat", accountPurchase: true, readingCreditType: "ten_card" }
  });
  assert.equal(invalidTypeOrder.response.status, 400);

  const checkout = await request("/api/paypal/orders", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {
      serviceId: "automated-extended-reading",
      accountPurchase: true,
      readingCreditType: "ten_card"
    }
  });
  assert.equal(checkout.response.status, 201);
  const payment = db.prepare(`
    SELECT reading_credit_type, status
    FROM payment_orders
    WHERE paypal_order_id = ?
  `).get(checkout.data.id);
  assert.equal(payment.reading_credit_type, "ten_card");
  db.prepare(`
    UPDATE payment_orders
    SET status = 'COMPLETED', completed_at = datetime('now')
    WHERE paypal_order_id = ?
  `).run(checkout.data.id);

  const accountWithCredit = await request("/api/readings", { cookie: login.cookie });
  assert.equal(accountWithCredit.data.unlimitedReadingAccess, true);
  assert.equal(accountWithCredit.data.availableReadingCredits, 0);
  assert.equal(accountWithCredit.data.availableTenCardReadingCredits, 1);

  const generated = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: tenCardLayout
  });
  assert.equal(generated.response.status, 200);
  assert.equal(generated.data.availableTenCardReadingCredits, 0);
  assert.equal(
    db.prepare("SELECT fulfillment_status FROM payment_orders WHERE paypal_order_id = ?")
      .get(checkout.data.id).fulfillment_status,
    "fulfilled"
  );

  const secondReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: tenCardLayout
  });
  assert.equal(secondReading.response.status, 402);
});

async function createHarness(t, {
  dataImportSecret = "",
  nodeEnv = "test",
  fetchImpl,
  aiApiKey = "",
  paypalWebhookId = "test-webhook"
} = {}) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "extended-reading-test-"));
  const db = openDatabase(path.join(directory, "test.sqlite"));
  const aiTarotMeaningsPath = path.join(directory, "AI Tarot Meanings.json");
  const config = {
    nodeEnv,
    paymentCurrency: "USD",
    paypalClientId: "test-client",
    paypalClientSecret: "test-secret",
    paypalWebhookId,
    paypalEnvironment: "sandbox",
    paypalSubscriptionPlanId: "P-14D21301WN7748233NMG2EBY",
    aiApiKey,
    aiApiUrl: "https://provider.test/v1/chat/completions",
    aiModel: "test-model",
    emailMode: "mock",
    adminUsername: "",
    adminEmail: "",
    adminPassword: "",
    dataImportSecret
  };
  const paypalSubscriptions = new Map();
  const paypal = {
    isConfigured: () => true,
    createOrder: async () => ({
      id: "TEST",
      links: [{ rel: "approve", href: "https://www.paypal.com/checkoutnow?token=TEST" }]
    }),
    createSubscription: async () => ({
      id: "TEST-SUBSCRIPTION",
      links: [{ rel: "approve", href: "https://www.paypal.com/subscribe?token=TEST" }]
    }),
    captureOrder: async () => ({ id: "TEST", status: "COMPLETED" }),
    getSubscription: async (id) => {
      if (!paypalSubscriptions.has(id)) throw new Error("PayPal subscription not found.");
      return paypalSubscriptions.get(id);
    },
    verifyWebhook: async () => ({ verification_status: "SUCCESS" })
  };
  const app = createApplication({ db, config, paypal, fetchImpl, aiTarotMeaningsPath });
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

  return {
    db,
    aiTarotMeaningsPath,
    request,
    setPayPalSubscription: (id, subscription) => paypalSubscriptions.set(id, subscription)
  };
}

test("admin seeding rejects a client username or email instead of converting the client", async (t) => {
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

  assert.throws(
    () => createAdminSeeder(db, {
      username: "demo",
      email: "3rdeyezenn@gmail.com",
      passwordHash: adminHash
    }),
    /ADMIN_EMAIL is already assigned to a client account/
  );

  const preservedClient = db.prepare("SELECT id, username, email, role, password_hash FROM users WHERE id = ?")
    .get(accountId);
  assert.equal(preservedClient.username, "formerclient");
  assert.equal(preservedClient.email, "3rdeyezenn@gmail.com");
  assert.equal(preservedClient.role, "client");
  assert.equal(preservedClient.password_hash, clientHash);
  assert.equal(
    db.prepare("SELECT account_id FROM payment_orders WHERE paypal_order_id = ?")
      .get("EXISTING-CLIENT-ORDER").account_id,
    accountId
  );

  const bootstrap = await request("/api/bootstrap");
  const adminLogin = await request("/api/auth/login", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { username: "demo", password: "Admin#12345678" }
  });
  assert.equal(adminLogin.response.status, 401);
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

test("the data importer rejects a client whose email belongs to the live admin account", async (t) => {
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
  assert.equal(result.response.status, 409);
  assert.match(result.data.error, /conflicts with an existing live account/);

  const admin = db.prepare("SELECT id, role, password_hash FROM users WHERE id = ?")
    .get(Number(adminResult.lastInsertRowid));
  assert.equal(admin.role, "admin");
  assert.equal(admin.password_hash, adminHash);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE paypal_order_id = 'CONVERTED-CLIENT-ORDER'").get().count,
    0
  );

  const allConflicts = await request("/api/admin/data-import", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    body: { ...payload, skipConflictingAccounts: true }
  });
  assert.equal(allConflicts.response.status, 409);
  assert.match(allConflicts.data.error, /All imported accounts conflict/);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM data_import_guard").get().count, 0);
});

test("the data importer can skip conflicting clients and their associated records", async (t) => {
  const secret = "c".repeat(64);
  const { db, request } = await createHarness(t, {
    dataImportSecret: secret,
    nodeEnv: "production"
  });
  const adminHash = await hashPassword("Admin#12345678");
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('demo', 'shared@example.com', ?, 'admin')
  `).run(adminHash);

  const passwordHash = await hashPassword("Client#12");
  const timestamp = "2024-01-01 00:00:00";
  const pdfData = Buffer.from("%PDF-test").toString("base64");
  const payload = {
    version: 1,
    skipConflictingAccounts: true,
    users: [
      {
        id: 8,
        username: "conflictedclient",
        email: "shared@example.com",
        password_hash: passwordHash,
        role: "client",
        created_at: timestamp
      },
      {
        id: 9,
        username: "retainedclient",
        email: "retained@example.com",
        password_hash: passwordHash,
        role: "client",
        created_at: timestamp
      }
    ],
    payment_orders: [8, 9].map((accountId) => ({
      paypal_order_id: `CLIENT-${accountId}-ORDER`,
      capture_id: null,
      status: "COMPLETED",
      amount: "7.77",
      currency: "USD",
      source: "paypal",
      service_id: "automated-extended-reading",
      fulfillment_status: "fulfilled",
      account_id: accountId,
      created_at: timestamp,
      completed_at: timestamp
    })),
    readings: [8, 9].map((accountId) => ({
      id: accountId,
      account_id: accountId,
      payment_order_id: `CLIENT-${accountId}-ORDER`,
      title: `Reading ${accountId}`,
      payload: JSON.stringify({ meta: { title: `Reading ${accountId}` } }),
      created_at: timestamp,
      updated_at: timestamp
    })),
    three_card_readings: [8, 9].map((accountId) => ({
      id: accountId,
      account_id: accountId,
      payload: JSON.stringify({ cards: [] }),
      created_at: timestamp
    })),
    reading_profiles: [8, 9].map((accountId) => ({
      account_id: accountId,
      date_of_birth: "2000-01-01",
      full_birth_name: "",
      married_name: "",
      birth_time: "Unknown",
      location: "Test City",
      location_id: "test-city",
      location_latitude: 0,
      location_longitude: 0,
      consent: 1,
      updated_at: timestamp
    })),
    reading_attachments: [8, 9].map((readingId) => ({
      reading_id: readingId,
      filename: `reading-${readingId}.pdf`,
      content_type: "application/pdf",
      data: pdfData,
      size_bytes: Buffer.from(pdfData, "base64").length,
      updated_at: timestamp
    }))
  };

  const result = await request("/api/admin/data-import", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    body: payload
  });

  assert.equal(result.response.status, 201);
  assert.deepEqual(result.data.imported, {
    accounts: 1,
    matchedAccounts: 0,
    skippedAccounts: 1,
    paymentOrders: 1,
    readings: 1,
    threeCardReadings: 1,
    profiles: 1,
    attachments: 1
  });
  assert.equal(
    db.prepare("SELECT role FROM users WHERE username = 'demo'").get().role,
    "admin"
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE username = 'retainedclient' AND role = 'client'").get().count,
    1
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE username = 'conflictedclient'").get().count,
    0
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE paypal_order_id = 'CLIENT-8-ORDER'").get().count,
    0
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM readings WHERE payment_order_id = 'CLIENT-8-ORDER'").get().count,
    0
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM three_card_readings").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM reading_profiles").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM reading_attachments").get().count, 1);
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

test("PayPal order creation returns the server-created approval link", async (t) => {
  const { db, request } = await createHarness(t);
  const bootstrap = await request("/api/bootstrap");
  const order = await request("/api/paypal/orders", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { serviceId: "automated-extended-reading" }
  });

  assert.equal(order.response.status, 201);
  assert.equal(order.data.id, "TEST");
  assert.equal(order.data.approveUrl, "https://www.paypal.com/checkoutnow?token=TEST");
  assert.equal(order.data.serviceId, "automated-extended-reading");
  assert.equal(order.data.amount, "3.69");
  assert.deepEqual(
    bootstrap.data.services.map(({ name, amount }) => [name, amount]),
    [
      ["Automated Extended Reading", "3.69"],
      ["Live Chat", "7.77"],
      ["Both Extended & Live Chats", "17.77"],
      ["Reading Recorded Live", "27.77"],
      ["Live Presentation", "77.77"]
    ]
  );
  assert.equal(
    db.prepare("SELECT status FROM payment_orders WHERE paypal_order_id = ?").get("TEST").status,
    "CREATED"
  );
});

test("monthly subscription payments grant ten reading credits and one chat credit once per billing event", async (t) => {
  const { db, request, setPayPalSubscription } = await createHarness(t);
  const passwordHash = await hashPassword("Client#12");
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('subscriptionclient', 'subscription@example.com', ?, 'client')
  `).run(passwordHash);

  const anonymous = await request("/api/bootstrap");
  const guestIntent = await request("/api/paypal/subscriptions/intents", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: {}
  });
  assert.equal(guestIntent.response.status, 403);

  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "subscriptionclient", password: "Client#12" }
  });
  assert.equal(login.response.status, 200);

  const intent = await request("/api/paypal/subscriptions/intents", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {}
  });
  assert.equal(intent.response.status, 201);
  assert.equal(intent.data.planId, "P-14D21301WN7748233NMG2EBY");
  assert.equal(intent.data.approveUrl, "https://www.paypal.com/subscribe?token=TEST");

  const subscription = {
    id: "I-SUBSCRIPTION-1",
    custom_id: intent.data.customId,
    plan_id: intent.data.planId,
    status: "ACTIVE",
    billing_info: { next_billing_time: "2099-02-01T00:00:00Z" }
  };
  setPayPalSubscription(subscription.id, subscription);

  const confirmation = await request("/api/paypal/subscriptions/confirm", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: { subscriptionId: subscription.id }
  });
  assert.equal(confirmation.response.status, 200);
  assert.equal(confirmation.data.subscription.active, true);

  await request("/api/paypal/webhook", {
    method: "POST",
    body: {
      event_type: "BILLING.SUBSCRIPTION.ACTIVATED",
      resource: subscription
    }
  });
  const paymentEvent = {
    event_type: "PAYMENT.SALE.COMPLETED",
    create_time: "2099-01-01T00:00:00Z",
    resource: {
      id: "I-SALE-1",
      billing_agreement_id: subscription.id,
      amount: { total: "7.77", currency: "USD" },
      create_time: "2099-01-01T00:00:00Z"
    }
  };
  const firstDelivery = await request("/api/paypal/webhook", { method: "POST", body: paymentEvent });
  const duplicateDelivery = await request("/api/paypal/webhook", { method: "POST", body: paymentEvent });

  assert.equal(firstDelivery.response.status, 200);
  assert.equal(duplicateDelivery.response.status, 200);
  const invalidPayment = await request("/api/paypal/webhook", {
    method: "POST",
    body: {
      ...paymentEvent,
      resource: {
        ...paymentEvent.resource,
        id: "I-SALE-INVALID",
        amount: { total: "7.76", currency: "USD" }
      }
    }
  });
  assert.equal(invalidPayment.response.status, 400);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE subscription_id = ? AND service_id = 'automated-extended-reading'")
      .get(subscription.id).count,
    10
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE subscription_id = ? AND service_id = 'live-chat'")
      .get(subscription.id).count,
    1
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM subscription_billing_events WHERE transaction_id = ?")
      .get("I-SALE-1").count,
    1
  );

  const currentCredits = await request("/api/readings", { cookie: login.cookie });
  assert.equal(currentCredits.data.subscription.remainingReadingCredits, 10);
  assert.equal(currentCredits.data.subscription.remainingLiveChatCredits, 1);
  assert.equal(currentCredits.data.availableReadingCredits, 10);
  db.prepare("UPDATE payment_orders SET expires_at = '2000-01-01T00:00:00Z' WHERE subscription_id = ?")
    .run(subscription.id);
  const expiredCredits = await request("/api/readings", { cookie: login.cookie });
  assert.equal(expiredCredits.data.subscription.remainingReadingCredits, 0);
  assert.equal(expiredCredits.data.subscription.remainingLiveChatCredits, 0);
  assert.equal(expiredCredits.data.availableReadingCredits, 0);
  assert.equal(expiredCredits.data.readingQuota.unlimited, false);
});

test("a subscription promo code grants one 30-day no-charge subscription", async (t) => {
 const { db, request } = await createHarness(t);
 const passwordHash = await hashPassword("Client#12");
 db.prepare(`
   INSERT INTO users (username, email, password_hash, role)
   VALUES ('promoclient', 'promo@example.com', ?, 'client')
 `).run(passwordHash);
 const anonymous = await request("/api/bootstrap");
 const login = await request("/api/auth/login", {
   method: "POST",
   cookie: anonymous.cookie,
   csrfToken: anonymous.data.csrfToken,
   body: { username: "promoclient", password: "Client#12" }
 });
 const redemption = await request("/api/paypal/subscriptions/redeem", {
   method: "POST",
   cookie: login.cookie,
   csrfToken: login.data.csrfToken,
   body: { code: "ZENN30-ZANL-7UPT-4HYE-JXFY" }
 });

 assert.equal(redemption.response.status, 201);
 assert.equal(redemption.data.subscription.active, true);
 assert.equal(redemption.data.subscription.source, "promo");
 assert.equal(redemption.data.subscription.status, "TRIAL");
 assert.equal(redemption.data.subscription.remainingReadingCredits, 10);
 assert.equal(redemption.data.subscription.remainingLiveChatCredits, 1);
 const accountId = db.prepare("SELECT id FROM users WHERE username = 'promoclient'").get().id;
 const redeemedAt = db.prepare(
   "SELECT redeemed_at FROM subscription_promo_codes WHERE redeemed_by = ?"
 ).get(accountId).redeemed_at;
 const duration = Date.parse(redemption.data.subscription.nextBillingTime) - Date.parse(redeemedAt);
 assert.ok(duration >= 30 * 24 * 60 * 60 * 1000);
 assert.ok(duration < 30 * 24 * 60 * 60 * 1000 + 1000);
 assert.equal(
   db.prepare("SELECT COUNT(*) AS count FROM subscription_billing_events WHERE subscription_id LIKE 'PROMO-%'").get().count,
   1
 );
 const secondCode = await request("/api/paypal/subscriptions/redeem", {
   method: "POST",
   cookie: login.cookie,
   csrfToken: login.data.csrfToken,
   body: { code: "ZENN30-VHQP-5M87-U3ZP-EDQJ" }
 });
 assert.equal(secondCode.response.status, 409);
});

test("service promo codes redeem only their matching service and create a complimentary order", async (t) => {
 const { db, request } = await createHarness(t);
 const unlimitedReadingCode = db.prepare(`
   SELECT service_id, unlimited_reading_access
   FROM service_promo_codes
   WHERE code_hash = ?
 `).get("55e9c48f6ba4833377b2b36804ba7a7da87205c7652861a2c8b0e8b3e83b5bfb");
 assert.equal(unlimitedReadingCode.service_id, "automated-extended-reading");
 assert.equal(unlimitedReadingCode.unlimited_reading_access, 1);
 for (const serviceId of [
   "automated-extended-reading",
   "live-chat",
   "live-chat-extended-reading",
   "recorded-live-presentation",
   "live-reader"
 ]) {
   assert.equal(
     db.prepare("SELECT COUNT(*) AS count FROM service_promo_codes WHERE service_id = ?").get(serviceId).count,
     5
   );
 }

 const passwordHash = await hashPassword("Client#12");
 db.prepare(`
   INSERT INTO users (username, email, password_hash, role)
   VALUES ('servicecodeclient', 'service-code@example.com', ?, 'client')
 `).run(passwordHash);

 const bootstrap = await request("/api/bootstrap");
 const login = await request("/api/auth/login", {
   method: "POST",
   cookie: bootstrap.cookie,
   csrfToken: bootstrap.data.csrfToken,
   body: { username: "servicecodeclient", password: "Client#12" }
 });
 const accountId = db.prepare(
   "SELECT id FROM users WHERE username = 'servicecodeclient'"
 ).get().id;
 const code = "ZENN-READ-TEST-CODE";
 const codeHash = createHash("sha256").update(code).digest("hex");
 db.prepare("INSERT INTO service_promo_codes (code_hash, service_id) VALUES (?, ?)")
   .run(codeHash, "automated-extended-reading");

 const wrongService = await request("/api/services/redeem", {
   method: "POST",
   cookie: login.cookie,
   csrfToken: login.data.csrfToken,
   body: { serviceId: "live-chat", code }
 });
 assert.equal(wrongService.response.status, 400);
 assert.equal(
   db.prepare("SELECT redeemed_by FROM service_promo_codes WHERE code_hash = ?").get(codeHash).redeemed_by,
   null
 );

 const redemption = await request("/api/services/redeem", {
   method: "POST",
   cookie: login.cookie,
   csrfToken: login.data.csrfToken,
   body: { serviceId: "automated-extended-reading", code }
 });
 assert.equal(redemption.response.status, 201);
 assert.equal(redemption.data.purchase.serviceId, "automated-extended-reading");
 const purchase = db.prepare(`
   SELECT status, amount, source, service_id, account_id
   FROM payment_orders WHERE paypal_order_id = ?
 `).get(redemption.data.purchase.orderId);
 assert.equal(purchase.status, "COMPLETED");
 assert.equal(purchase.amount, "0.00");
 assert.equal(purchase.source, "admin_credit");
 assert.equal(purchase.service_id, "automated-extended-reading");
 assert.equal(purchase.account_id, accountId);

 const reusedCode = await request("/api/services/redeem", {
   method: "POST",
   cookie: login.cookie,
   csrfToken: login.data.csrfToken,
   body: { serviceId: "automated-extended-reading", code }
 });
 assert.equal(reusedCode.response.status, 400);
});

test("legacy unlimited service-code redemptions remain active after database migration", async (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "service-code-migration-test-"));
  const databasePath = path.join(directory, "test.sqlite");
  let db = openDatabase(databasePath);
  t.after(() => {
    if (db.open) db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const passwordHash = await hashPassword("Client#12");
  const account = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('legacyunlimitedclient', 'legacy-unlimited@example.com', ?, 'client')
  `).run(passwordHash);
  const codeHash = createHash("sha256")
    .update("ZENN-READ-4DDBEE7A7397E7E4E122")
    .digest("hex");
  const redeemedAt = new Date().toISOString();
  db.prepare(`
    UPDATE service_promo_codes
    SET redeemed_by = ?, redeemed_at = ?
    WHERE code_hash = ? AND unlimited_reading_access = 1
  `).run(Number(account.lastInsertRowid), redeemedAt, codeHash);
  db.close();

  db = openDatabase(databasePath);
  const migratedRedemption = db.prepare(`
    SELECT account_id, redeemed_at
    FROM service_promo_code_redemptions
    WHERE code_hash = ? AND account_id = ?
  `).get(codeHash, Number(account.lastInsertRowid));
  assert.equal(migratedRedemption.account_id, Number(account.lastInsertRowid));
  assert.equal(migratedRedemption.redeemed_at, redeemedAt);
});

test("unlimited reading promo access permanently unlocks repeated automated readings", async (t) => {
  const { db, request } = await createHarness(t, {
    aiApiKey: "test-key",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify([{
              card_name: "The Fool",
              ai_summary: "A fresh beginning with room for curiosity."
            }])
          }
        }]
      })
    })
  });
  const passwordHash = await hashPassword("Client#12");
  const insertedUser = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('unlimitedreadingclient', 'unlimited-reading@example.com', ?, 'client')
  `).run(passwordHash);
  const accountId = Number(insertedUser.lastInsertRowid);
  const secondInsertedUser = db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('unlimitedreadingclient2', 'unlimited-reading2@example.com', ?, 'client')
  `).run(passwordHash);
  const secondAccountId = Number(secondInsertedUser.lastInsertRowid);
  const bootstrap = await request("/api/bootstrap");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: bootstrap.cookie,
    csrfToken: bootstrap.data.csrfToken,
    body: { username: "unlimitedreadingclient", password: "Client#12" }
  });
  const secondBootstrap = await request("/api/bootstrap");
  const secondLogin = await request("/api/auth/login", {
    method: "POST",
    cookie: secondBootstrap.cookie,
    csrfToken: secondBootstrap.data.csrfToken,
    body: { username: "unlimitedreadingclient2", password: "Client#12" }
  });
  const code = "ZENN-READ-4DDBEE7A7397E7E4E122";
  const codeHash = createHash("sha256").update(code).digest("hex");
  assert.equal(
    db.prepare("SELECT unlimited_reading_access FROM service_promo_codes WHERE code_hash = ?").get(codeHash)
      .unlimited_reading_access,
    1
  );

  const redemption = await request("/api/services/redeem", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: { serviceId: "automated-extended-reading", code }
  });
  assert.equal(redemption.response.status, 201);

  const secondRedemption = await request("/api/services/redeem", {
    method: "POST",
    cookie: secondLogin.cookie,
    csrfToken: secondLogin.data.csrfToken,
    body: { serviceId: "automated-extended-reading", code }
  });
  assert.equal(secondRedemption.response.status, 201);
  const repeatRedemption = await request("/api/services/redeem", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: { serviceId: "automated-extended-reading", code }
  });
  assert.equal(repeatRedemption.response.status, 200);
  assert.equal(repeatRedemption.data.alreadyRedeemed, true);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM service_promo_code_redemptions WHERE code_hash = ?")
      .get(codeHash).count,
    2
  );

  const layoutBody = {
    kind: "layout_spread",
    layoutName: "3-Card Quick Spread",
    cards: [{
      position: "Card 1",
      positionTitle: "Who / What",
      cardName: "The Fool",
      cardMeaning: "A fresh beginning.",
      positionMeaning: "The central subject.",
      sources: {}
    }]
  };
  const firstReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: layoutBody
  });
  const secondReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: layoutBody
  });
  assert.equal(firstReading.response.status, 200);
  assert.equal(secondReading.response.status, 200);
  assert.notEqual(firstReading.data.savedReading.paymentOrderId, secondReading.data.savedReading.paymentOrderId);
  assert.equal(secondReading.data.unlimitedReadingAccess, true);

  const account = await request("/api/readings", { cookie: login.cookie });
  assert.equal(account.data.unlimitedReadingAccess, true);
  assert.equal(account.data.availableReadingCredits, 0);
  assert.equal(account.data.readings.length, 2);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE account_id = ? AND service_id = 'automated-extended-reading' AND status = 'COMPLETED'")
      .get(accountId).count,
    2
  );
  const secondAccount = await request("/api/readings", { cookie: secondLogin.cookie });
  assert.equal(secondAccount.data.unlimitedReadingAccess, true);
  const secondAccountReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: secondLogin.cookie,
    csrfToken: secondLogin.data.csrfToken,
    body: layoutBody
  });
  assert.equal(secondAccountReading.response.status, 200);
  assert.equal(secondAccountReading.data.unlimitedReadingAccess, true);
  const secondAccountSecondReading = await request("/api/readings/generate", {
    method: "POST",
    cookie: secondLogin.cookie,
    csrfToken: secondLogin.data.csrfToken,
    body: layoutBody
  });
  assert.equal(secondAccountSecondReading.response.status, 200);
  assert.equal(secondAccountSecondReading.data.unlimitedReadingAccess, true);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE account_id = ? AND service_id = 'automated-extended-reading' AND status = 'COMPLETED'")
      .get(secondAccountId).count,
    2
  );
});

test("subscription checkout requires a PayPal webhook configuration", async (t) => {
  const { db, request } = await createHarness(t, { paypalWebhookId: "" });
  const passwordHash = await hashPassword("Client#12");
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES ('subscriptionclient', 'subscription@example.com', ?, 'client')
  `).run(passwordHash);

  const anonymous = await request("/api/bootstrap");
  assert.equal(anonymous.data.subscriptionPlan.id, "");
  const login = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymous.cookie,
    csrfToken: anonymous.data.csrfToken,
    body: { username: "subscriptionclient", password: "Client#12" }
  });
  assert.equal(login.response.status, 200);

  const intent = await request("/api/paypal/subscriptions/intents", {
    method: "POST",
    cookie: login.cookie,
    csrfToken: login.data.csrfToken,
    body: {}
  });
  assert.equal(intent.response.status, 503);
  assert.match(intent.data.error, /subscription plan is not configured/i);
});
