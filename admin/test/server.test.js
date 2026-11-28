import assert from "node:assert/strict";
import { once } from "node:events";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApplication, readConfig } from "../server.js";
import { createAdminSeeder, openDatabase } from "../src/database.js";
import { hashPassword, hashToken, normalizeSignupCode } from "../src/security.js";

test("payment pricing defaults to the agreed amount and rejects unsafe values", () => {
  assert.equal(readConfig({}).paymentAmount, "77.77");
  assert.equal(readConfig({ PAYMENT_AMOUNT: "77.77" }).paymentCurrency, "USD");
  assert.throws(() => readConfig({ PAYMENT_AMOUNT: "0" }), /PAYMENT_AMOUNT/);
  assert.throws(() => readConfig({ PAYMENT_AMOUNT: "77.777" }), /PAYMENT_AMOUNT/);
  assert.throws(() => readConfig({ PAYMENT_CURRENCY: "US" }), /PAYMENT_CURRENCY/);
});

test("existing payment databases migrate with existing orders marked as PayPal", (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "extended-reading-migration-test-"));
  const databasePath = path.join(directory, "legacy.sqlite");
  const legacyDb = new Database(databasePath);
  legacyDb.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE payment_orders (
      paypal_order_id TEXT PRIMARY KEY,
      capture_id TEXT UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('CREATED', 'COMPLETED')),
      amount TEXT NOT NULL,
      currency TEXT NOT NULL,
      account_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
    INSERT INTO payment_orders (paypal_order_id, status, amount, currency)
    VALUES ('LEGACY-ORDER', 'COMPLETED', '77.77', 'USD');
  `);
  legacyDb.close();

  const db = openDatabase(databasePath);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  assert.deepEqual(
    db.prepare("SELECT source, service_id, fulfillment_status FROM payment_orders WHERE paypal_order_id = ?")
      .get("LEGACY-ORDER"),
    {
      source: "paypal",
      service_id: "automated-extended-reading",
      fulfillment_status: "pending"
    }
  );
});

async function createHarness(t, { capturedAmount = null } = {}) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "extended-reading-test-"));
  const db = openDatabase(path.join(directory, "test.sqlite"));
  const config = {
    nodeEnv: "test",
    paymentAmount: "77.77",
    paymentCurrency: "USD",
    paypalClientId: "test-client",
    paypalClientSecret: "test-secret",
    paypalWebhookId: "test-webhook",
    paypalEnvironment: "sandbox"
  };
  let orderNumber = 0;
  const orderAmounts = new Map();
  const paypal = {
    isConfigured: () => true,
    createOrder: async ({ amount }) => {
      const id = `TEST-ORDER-${++orderNumber}`;
      orderAmounts.set(id, amount);
      return { id };
    },
    captureOrder: async (id) => ({
      id,
      status: "COMPLETED",
      purchase_units: [{
        payments: {
          captures: [{
            id: `CAPTURE-${id}`,
            status: "COMPLETED",
            amount: { value: capturedAmount || orderAmounts.get(id), currency_code: "USD" }
          }]
        }
      }]
    }),
    verifyWebhook: async () => ({ verification_status: "SUCCESS" })
  };
  const errors = [];
  const app = createApplication({
    db,
    config,
    paypal,
    logger: { error: (...args) => errors.push(args) }
  });
  const server = app.listen(0);
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  async function request(url, {
    method = "GET",
    cookie = "",
    csrfToken = "",
    body,
    rawBody,
    contentType = "application/pdf",
    extraHeaders = {}
  } = {}) {
    const headers = { ...extraHeaders };
    if (cookie) headers.Cookie = cookie;
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    if (rawBody !== undefined) {
      headers["Content-Type"] = contentType;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers,
      body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body)
    });
    const setCookie = response.headers.get("set-cookie");
    const cookieValue = setCookie ? setCookie.split(";")[0] : cookie;
    const bytes = Buffer.from(await response.arrayBuffer());
    const data = response.headers.get("content-type")?.includes("application/json")
      ? JSON.parse(bytes.toString("utf8"))
      : {};
    return {
      response,
      cookie: cookieValue,
      data,
      bytes
    };
  }

  return { db, request, errors };
}

test("the web app serves the React client and its separate admin/readings pages", async (t) => {
  const { request } = await createHarness(t);

  const portal = await request("/");
  assert.equal(portal.response.status, 200);
  assert.match(portal.bytes.toString("utf8"), /<title>3rdEye<\/title>/);

  const appRoute = await request("/offers");
  assert.equal(appRoute.response.status, 200);
  assert.match(appRoute.bytes.toString("utf8"), /<title>3rdEye<\/title>/);

  const admin = await request("/admin");
  assert.equal(admin.response.status, 200);
  assert.match(admin.bytes.toString("utf8"), /3RDEYE/);

  const adminOrders = await request("/admin/orders");
  assert.equal(adminOrders.response.status, 200);
  assert.match(adminOrders.bytes.toString("utf8"), /3RDEYE/);

  const readings = await request("/readings");
  assert.equal(readings.response.status, 200);
  assert.match(readings.bytes.toString("utf8"), /<title>3rdEye<\/title>/);
});

test("AI reading generation requires CSRF and an explicitly configured provider", async (t) => {
  const { request } = await createHarness(t);
  let result = await request("/api/bootstrap");
  const cookie = result.cookie;
  const csrfToken = result.data.csrfToken;

  result = await request("/api/readings/generate", {
    method: "POST",
    cookie,
    body: { kind: "zodiac", sign: "Aries" }
  });
  assert.equal(result.response.status, 403);

  result = await request("/api/readings/generate", {
    method: "POST",
    cookie,
    csrfToken,
    body: { kind: "zodiac", sign: "Aries" }
  });
  assert.equal(result.response.status, 503);
  assert.match(result.data.error, /not configured/);
});

test("a completed payment creates an account and subsequent purchases attach to it", async (t) => {
  const { db, request } = await createHarness(t);
  let result = await request("/api/bootstrap");
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.data.services.map((service) => [service.id, service.amount]), [
    ["automated-extended-reading", "7.77"],
    ["live-chat", "12.40"],
    ["live-chat-extended-reading", "17.77"],
    ["recorded-live-presentation", "17.77"],
    ["live-reader", "77.77"]
  ]);
  const cookie = result.cookie;
  let csrfToken = result.data.csrfToken;

  result = await request("/api/paypal/orders", {
    method: "POST",
    cookie,
    csrfToken,
    body: { serviceId: "made-up-service" }
  });
  assert.equal(result.response.status, 400);

  result = await request("/api/paypal/orders", {
    method: "POST",
    cookie,
    csrfToken,
    body: { accountPurchase: false, serviceId: "automated-extended-reading", amount: "0.01" }
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.data.amount, "7.77");
  assert.equal(result.data.serviceName, "Automated Extended Reading");
  assert.equal(
    db.prepare("SELECT amount FROM payment_orders WHERE paypal_order_id = ?").get(result.data.id).amount,
    "7.77"
  );
  const firstOrderId = result.data.id;

  result = await request(`/api/paypal/orders/${firstOrderId}/capture`, {
    method: "POST",
    cookie,
    csrfToken,
    body: {}
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.status, "COMPLETED");

  result = await request("/api/auth/signup", {
    method: "POST",
    cookie,
    csrfToken,
    body: {
      username: "moonreader",
      email: "client@example.com",
      password: "A-long-client-password-77",
      paypalOrderId: firstOrderId
    }
  });
  assert.equal(result.response.status, 201);
  const accountCookie = result.cookie;

  result = await request("/api/bootstrap", { cookie: accountCookie });
  assert.equal(result.data.user.username, "moonreader");
  csrfToken = result.data.csrfToken;

  result = await request("/api/auth/signup", {
    method: "POST",
    cookie: accountCookie,
    csrfToken,
    body: {
      username: "anotheruser",
      email: "another@example.com",
      password: "A-different-long-password-77",
      paypalOrderId: firstOrderId
    }
  });
  assert.equal(result.response.status, 402);

  result = await request("/api/paypal/orders", {
    method: "POST",
    cookie: accountCookie,
    csrfToken,
    body: { accountPurchase: true, serviceId: "live-reader" }
  });
  assert.equal(result.response.status, 201);
  const secondOrderId = result.data.id;

  result = await request(`/api/paypal/orders/${secondOrderId}/capture`, {
    method: "POST",
    cookie: accountCookie,
    csrfToken,
    body: {}
  });
  assert.equal(result.data.status, "COMPLETED");

  result = await request("/api/readings", { cookie: accountCookie });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.purchases.length, 2);
  assert.equal(result.data.purchases.filter((purchase) => purchase.status === "COMPLETED").length, 2);
  assert.ok(result.data.purchases.every((purchase) => !purchase.hasReading));
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_orders WHERE account_id IS NOT NULL AND status = 'COMPLETED'").get().count,
    2
  );
});

test("signup rejects unpaid orders and payment amounts that do not match configuration", async (t) => {
  const { request } = await createHarness(t, { capturedAmount: "77.78" });
  let result = await request("/api/bootstrap");
  const cookie = result.cookie;
  const csrfToken = result.data.csrfToken;

  result = await request("/api/paypal/orders", {
    method: "POST",
    cookie,
    csrfToken,
    body: { accountPurchase: false, serviceId: "live-reader" }
  });
  const orderId = result.data.id;

  result = await request(`/api/paypal/orders/${orderId}/capture`, {
    method: "POST",
    cookie,
    csrfToken,
    body: {}
  });
  assert.equal(result.response.status, 402);

  result = await request("/api/auth/signup", {
    method: "POST",
    cookie,
    csrfToken,
    body: {
      username: "paidclient",
      email: "paid@example.com",
      password: "Another-long-password-88",
      paypalOrderId: orderId
    }
  });
  assert.equal(result.response.status, 402);
});

test("admin-generated signup codes create one complimentary account and can only be redeemed once", async (t) => {
  const { db, request } = await createHarness(t);
  createAdminSeeder(db, {
    username: "readeradmin",
    email: "admin@example.com",
    passwordHash: await hashPassword("Admin-password-long-99")
  });

  let result = await request("/api/bootstrap");
  let adminCookie = result.cookie;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: result.data.csrfToken,
    body: { username: "readeradmin", password: "Admin-password-long-99" }
  });
  assert.equal(result.response.status, 200);
  adminCookie = result.cookie;
  result = await request("/api/bootstrap", { cookie: adminCookie });
  const adminCsrfToken = result.data.csrfToken;

  result = await request("/api/admin/signup-codes", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: adminCsrfToken,
    body: {}
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.data.codes.length, 5);
  assert.equal(new Set(result.data.codes).size, 5);
  assert.ok(result.data.codes.every((code) => /^ER-[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){2}$/.test(code)));
  const storedCodes = db.prepare("SELECT code_hash FROM signup_codes").all();
  assert.equal(storedCodes.length, 5);
  assert.ok(result.data.codes.every((code) => !storedCodes.some((stored) => stored.code_hash === code)));

  const signup = {
    username: "codeclient",
    email: "code-client@example.com",
    password: "Code-client-password-88",
    signupCode: result.data.codes[0].toLowerCase()
  };
  result = await request("/api/bootstrap");
  let clientCookie = result.cookie;
  result = await request("/api/auth/signup", {
    method: "POST",
    cookie: clientCookie,
    csrfToken: result.data.csrfToken,
    body: signup
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.data.user.username, signup.username);
  const accountId = result.data.user.id;

  const credit = db.prepare(`
    SELECT status, amount, source FROM payment_orders WHERE account_id = ?
  `).get(accountId);
  assert.deepEqual(credit, { status: "COMPLETED", amount: "0.00", source: "admin_credit" });
  assert.equal(db.prepare(`
    SELECT redeemed_by FROM signup_codes WHERE code_hash = ?
  `).get(hashToken(normalizeSignupCode(signup.signupCode))).redeemed_by, accountId);

  result = await request("/api/bootstrap");
  clientCookie = result.cookie;
  result = await request("/api/auth/signup", {
    method: "POST",
    cookie: clientCookie,
    csrfToken: result.data.csrfToken,
    body: {
      ...signup,
      username: "secondcodeclient",
      email: "second-code-client@example.com"
    }
  });
  assert.equal(result.response.status, 402);
});

test("admin can assign one paid purchase and the client can only read their own published reading", async (t) => {
  const { db, request } = await createHarness(t);
  createAdminSeeder(db, {
    username: "readeradmin",
    email: "admin@example.com",
    passwordHash: await hashPassword("Admin-password-long-99")
  });

  let result = await request("/api/bootstrap");
  const guestCookie = result.cookie;
  const guestCsrf = result.data.csrfToken;

  result = await request("/api/admin/clients", { cookie: guestCookie });
  assert.equal(result.response.status, 403);

  result = await request("/api/paypal/orders", {
    method: "POST",
    cookie: guestCookie,
    csrfToken: guestCsrf,
    body: { accountPurchase: false, serviceId: "automated-extended-reading" }
  });
  const orderId = result.data.id;
  result = await request(`/api/paypal/orders/${orderId}/capture`, {
    method: "POST",
    cookie: guestCookie,
    csrfToken: guestCsrf,
    body: {}
  });
  assert.equal(result.response.status, 200);
  result = await request("/api/auth/signup", {
    method: "POST",
    cookie: guestCookie,
    csrfToken: guestCsrf,
    body: {
      username: "paidreader",
      email: "paid@example.com",
      password: "A-long-client-password-77",
      paypalOrderId: orderId
    }
  });
  assert.equal(result.response.status, 201);
  const clientCookie = result.cookie;

  result = await request("/api/bootstrap");
  const anonymousCookie = result.cookie;
  const anonymousCsrf = result.data.csrfToken;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: anonymousCookie,
    csrfToken: anonymousCsrf,
    body: { username: "readeradmin", password: "Admin-password-long-99" }
  });
  assert.equal(result.response.status, 200);
  const adminCookie = result.cookie;
  result = await request("/api/bootstrap", { cookie: adminCookie });
  const adminCsrf = result.data.csrfToken;

  result = await request("/api/admin/purchases?email=paid%40example.com", {
    cookie: adminCookie
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.purchases.length, 1);
  assert.equal(result.data.purchases[0].orderId, orderId);
  assert.equal(result.data.purchases[0].serviceId, "automated-extended-reading");

  result = await request("/api/admin/orders", { cookie: adminCookie });
  assert.equal(result.response.status, 200);
  const adminOrder = result.data.orders.find((order) => order.orderId === orderId);
  assert.equal(adminOrder.serviceName, "Automated Extended Reading");
  assert.equal(adminOrder.fulfillmentStatus, "pending");
  result = await request(`/api/admin/orders/${encodeURIComponent(orderId)}/fulfillment`, {
    method: "PATCH",
    cookie: adminCookie,
    csrfToken: adminCsrf,
    body: { status: "in_progress" }
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.fulfillmentStatus, "in_progress");

  result = await request("/api/admin/readings", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: adminCsrf,
    body: {
      email: "paid@example.com",
      paymentOrderId: orderId,
      title: "First Reading",
      payload: {
        client: { name: "Client" },
        meta: { title: "First Reading" },
        media: { embedUrl: "" },
        slots: []
      }
    }
  });
  assert.equal(result.response.status, 201);

  result = await request("/api/readings", { cookie: clientCookie });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.readings.length, 1);
  assert.equal(result.data.readings[0].meta.title, "First Reading");

  result = await request("/api/admin/readings", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: adminCsrf,
    body: {
      email: "paid@example.com",
      paymentOrderId: orderId,
      title: "Duplicate",
      payload: { meta: { title: "Duplicate" } }
    }
  });
  assert.equal(result.response.status, 409);
});

test("admin-created clients receive one complimentary credit that can be assigned a reading", async (t) => {
  const { db, request } = await createHarness(t);
  createAdminSeeder(db, {
    username: "readeradmin",
    email: "admin@example.com",
    passwordHash: await hashPassword("Admin-password-long-99")
  });

  let result = await request("/api/bootstrap");
  let adminCookie = result.cookie;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: result.data.csrfToken,
    body: { username: "readeradmin", password: "Admin-password-long-99" }
  });
  assert.equal(result.response.status, 200);
  adminCookie = result.cookie;
  result = await request("/api/bootstrap", { cookie: adminCookie });
  const adminCsrfToken = result.data.csrfToken;
  const clientCredentials = {
    username: "complimentaryclient",
    email: "complimentary@example.com",
    password: "Client-password-Long-88"
  };

  result = await request("/api/admin/clients", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: adminCsrfToken,
    body: clientCredentials
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.data.username, clientCredentials.username);
  assert.equal(result.data.email, clientCredentials.email);
  assert.ok(result.data.creditId.startsWith("ADMIN-CREDIT-"));
  assert.equal(Object.hasOwn(result.data, "password"), false);
  const creditId = result.data.creditId;

  result = await request("/api/admin/clients", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: adminCsrfToken,
    body: clientCredentials
  });
  assert.equal(result.response.status, 409);

  result = await request("/api/admin/clients", { cookie: adminCookie });
  assert.equal(result.response.status, 200);
  const client = result.data.clients.find((item) => item.email === clientCredentials.email);
  assert.equal(client.completed_purchases, 1);
  assert.equal(client.available_readings, 1);

  result = await request(`/api/admin/purchases?email=${encodeURIComponent(clientCredentials.email)}`, {
    cookie: adminCookie
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.purchases.length, 1);
  assert.equal(result.data.purchases[0].orderId, creditId);
  assert.equal(result.data.purchases[0].source, "admin_credit");
  assert.equal(result.data.purchases[0].amount, "0.00");

  result = await request("/api/admin/readings", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: adminCsrfToken,
    body: {
      email: clientCredentials.email,
      paymentOrderId: creditId,
      title: "Complimentary Reading",
      payload: {
        client: { name: "Complimentary Client" },
        meta: { title: "Complimentary Reading" },
        media: { embedUrl: "" },
        slots: []
      }
    }
  });
  assert.equal(result.response.status, 201);

  result = await request("/api/bootstrap");
  let clientCookie = result.cookie;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: clientCookie,
    csrfToken: result.data.csrfToken,
    body: { username: clientCredentials.username, password: clientCredentials.password }
  });
  assert.equal(result.response.status, 200);
  clientCookie = result.cookie;
  result = await request("/api/readings", { cookie: clientCookie });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.readings.length, 1);
  assert.equal(result.data.readings[0].meta.title, "Complimentary Reading");
  assert.equal(result.data.purchases[0].source, "admin_credit");
});

test("birth chart PDFs are validated and only downloadable by the reading owner", async (t) => {
  const { db, request } = await createHarness(t);
  createAdminSeeder(db, {
    username: "readeradmin",
    email: "admin@example.com",
    passwordHash: await hashPassword("Admin-password-long-99")
  });
  const clientId = Number(db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES (?, ?, ?, 'client')
  `).run("pdfclient", "pdf-client@example.com", await hashPassword("Client-password-long-99")).lastInsertRowid);
  const otherClientId = Number(db.prepare(`
    INSERT INTO users (username, email, password_hash, role)
    VALUES (?, ?, ?, 'client')
  `).run("otherclient", "other-client@example.com", await hashPassword("Other-password-long-99")).lastInsertRowid);
  db.prepare(`
    INSERT INTO payment_orders
      (paypal_order_id, capture_id, status, amount, currency, account_id, completed_at)
    VALUES (?, ?, 'COMPLETED', '77.77', 'USD', ?, datetime('now'))
  `).run("PDF-PAID-ORDER", "PDF-PAID-CAPTURE", clientId);
  const readingId = Number(db.prepare(`
    INSERT INTO readings (account_id, payment_order_id, title, payload)
    VALUES (?, ?, ?, ?)
  `).run(
    clientId,
    "PDF-PAID-ORDER",
    "Birth Chart Reading",
    JSON.stringify({
      client: { name: "PDF Client", astrologyNotes: "" },
      meta: { title: "Birth Chart Reading" },
      media: { embedUrl: "" },
      slots: []
    })
  ).lastInsertRowid);

  let result = await request("/api/bootstrap");
  let adminCookie = result.cookie;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: adminCookie,
    csrfToken: result.data.csrfToken,
    body: { username: "readeradmin", password: "Admin-password-long-99" }
  });
  assert.equal(result.response.status, 200);
  adminCookie = result.cookie;
  result = await request("/api/bootstrap", { cookie: adminCookie });
  const adminCsrfToken = result.data.csrfToken;
  const pdf = Buffer.from("%PDF-1.4\nPDF test data\n%%EOF\n", "ascii");

  result = await request(`/api/admin/readings/${readingId}/birth-chart-pdf`, {
    method: "PUT",
    cookie: adminCookie,
    csrfToken: adminCsrfToken,
    rawBody: Buffer.from("not a pdf"),
    extraHeaders: { "X-File-Name": "chart.pdf" }
  });
  assert.equal(result.response.status, 415);

  result = await request(`/api/admin/readings/${readingId}/birth-chart-pdf`, {
    method: "PUT",
    cookie: adminCookie,
    csrfToken: adminCsrfToken,
    rawBody: pdf,
    extraHeaders: { "X-File-Name": "birth-chart.pdf" }
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.filename, "birth-chart.pdf");
  assert.equal(result.data.sizeBytes, pdf.length);

  result = await request(`/api/admin/readings/${readingId}/birth-chart-pdf`, {
    cookie: adminCookie
  });
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.bytes, pdf);

  result = await request("/api/admin/readings", { cookie: adminCookie });
  assert.equal(result.data.readings[0].hasBirthChartPdf, true);
  assert.equal(result.data.readings[0].birthChartPdfFilename, "birth-chart.pdf");

  result = await request("/api/bootstrap");
  let clientCookie = result.cookie;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: clientCookie,
    csrfToken: result.data.csrfToken,
    body: { username: "pdfclient", password: "Client-password-long-99" }
  });
  assert.equal(result.response.status, 200);
  clientCookie = result.cookie;
  result = await request("/api/readings", { cookie: clientCookie });
  assert.equal(result.data.readings[0].hasBirthChartPdf, true);
  assert.equal(result.data.readings[0].birthChartPdfFilename, "birth-chart.pdf");

  result = await request(`/api/readings/${readingId}/birth-chart-pdf`, {
    cookie: clientCookie
  });
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.bytes, pdf);

  result = await request("/api/bootstrap");
  let otherClientCookie = result.cookie;
  result = await request("/api/auth/login", {
    method: "POST",
    cookie: otherClientCookie,
    csrfToken: result.data.csrfToken,
    body: { username: "otherclient", password: "Other-password-long-99" }
  });
  assert.equal(result.response.status, 200);
  otherClientCookie = result.cookie;
  result = await request(`/api/readings/${readingId}/birth-chart-pdf`, {
    cookie: otherClientCookie
  });
  assert.equal(result.response.status, 404);
});
