import dotenv from "dotenv";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase, createAdminSeeder } from "./src/database.js";
import { getService, services } from "./src/catalog.js";
import { createPayPalClient } from "./src/paypal.js";
import {
  hashPassword,
  hashToken,
  newSignupCode,
  newOpaqueToken,
  normalizeSignupCode,
  validEmail,
  verifyPassword
} from "./src/security.js";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(rootDirectory, ".env") });
const frontendDirectory = path.resolve(rootDirectory, "../dist");
const SESSION_COOKIE = "extended_reading_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const MAX_BIRTH_CHART_PDF_BYTES = 10 * 1024 * 1024;

function readConfig(env = process.env) {
  const amount = Number(env.PAYMENT_AMOUNT || "77.77");
  if (!Number.isFinite(amount) || amount <= 0 || !/^\d{1,6}(\.\d{1,2})?$/.test(env.PAYMENT_AMOUNT || "77.77")) {
    throw new Error("PAYMENT_AMOUNT must be a positive amount with up to two decimals.");
  }

  const currency = (env.PAYMENT_CURRENCY || "USD").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("PAYMENT_CURRENCY must be a three-letter currency code.");
  }

  const paypalEnvironment = env.PAYPAL_ENV || "sandbox";
  if (!["sandbox", "live"].includes(paypalEnvironment)) {
    throw new Error("PAYPAL_ENV must be either sandbox or live.");
  }

  return {
    port: Number(env.PORT || 3000),
    nodeEnv: env.NODE_ENV || "development",
    databasePath: path.resolve(path.dirname(rootDirectory), env.DATABASE_PATH || "data/extended-reading.sqlite"),
    paymentAmount: amount.toFixed(2),
    paymentCurrency: currency,
    paypalEnvironment,
    aiApiKey: env.AI_API_KEY || "",
    aiApiUrl: env.AI_API_URL || "https://api.openai.com/v1/chat/completions",
    aiModel: env.AI_MODEL || "gpt-4o-mini",
    paypalClientId: env.PAYPAL_CLIENT_ID || "",
    paypalClientSecret: env.PAYPAL_CLIENT_SECRET || "",
    paypalWebhookId: env.PAYPAL_WEBHOOK_ID || "",
    adminUsername: env.ADMIN_USERNAME || "",
    adminEmail: env.ADMIN_EMAIL || "",
    adminPassword: env.ADMIN_PASSWORD || ""
  };
}

function createApplication({ db, config, paypal, logger = console }) {
  const app = express();
  if (config.nodeEnv === "production") {
    app.set("trust proxy", 1);
  }

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });

  app.use(express.json({ limit: "1mb" }));

  function writeSessionCookie(res, token) {
    const secure = config.nodeEnv === "production";
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: SESSION_TTL_SECONDS * 1000
    });
  }

  function createSession(accountId = null) {
    const token = newOpaqueToken();
    const csrfToken = newOpaqueToken();
    const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    db.prepare(`
      INSERT INTO sessions (token_hash, csrf_token, account_id, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(hashToken(token), csrfToken, accountId, expiresAt);
    return { token, csrfToken, accountId, expiresAt };
  }

  app.use("/api", (req, res, next) => {
    const now = Math.floor(Date.now() / 1000);
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    let token = req.cookies?.[SESSION_COOKIE];
    if (!token) {
      const cookieHeader = req.get("cookie") || "";
      const cookie = cookieHeader.split(";").map((part) => part.trim())
        .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
      token = cookie ? decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)) : "";
    }

    let session = null;
    if (token) {
      session = db.prepare(`
        SELECT s.token_hash, s.csrf_token, s.account_id, s.expires_at,
               u.username, u.email, u.role
        FROM sessions s
        LEFT JOIN users u ON u.id = s.account_id
        WHERE s.token_hash = ? AND s.expires_at > ?
      `).get(hashToken(token), now);
    }

    if (!session) {
      if (token) {
        db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
      }
      session = createSession();
      token = session.token;
      writeSessionCookie(res, token);
      session.token_hash = hashToken(token);
      session.csrf_token = session.csrfToken;
      session.account_id = null;
      session.username = null;
      session.email = null;
      session.role = null;
    }

    req.sessionData = session;
    next();
  });

  app.use(express.static(frontendDirectory));

  function rotateSession(req, res, accountId) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(req.sessionData.token_hash);
    const nextSession = createSession(accountId);
    writeSessionCookie(res, nextSession.token);
    req.sessionData = {
      token_hash: hashToken(nextSession.token),
      csrf_token: nextSession.csrfToken,
      account_id: accountId,
      expires_at: nextSession.expiresAt
    };
  }

  function requireCsrf(req, res, next) {
    const token = req.get("x-csrf-token");
    if (!token || token !== req.sessionData.csrf_token) {
      return res.status(403).json({ error: "Your session expired. Refresh the page and try again." });
    }
    next();
  }

  function requireAccount(req, res, next) {
    if (!req.sessionData.account_id) {
      return res.status(401).json({ error: "Please sign in to continue." });
    }
    next();
  }

  function requireClient(req, res, next) {
    if (!req.sessionData.account_id || req.sessionData.role !== "client") {
      return res.status(403).json({ error: "A client account is required." });
    }
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.sessionData.account_id || req.sessionData.role !== "admin") {
      return res.status(403).json({ error: "Administrator access is required." });
    }
    next();
  }

  function publicAccount(user) {
    return user ? {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role
    } : null;
  }

  function sendBirthChartPdf(res, readingId, accountId = null) {
    if (!Number.isSafeInteger(readingId) || readingId < 1) {
      return res.status(400).json({ error: "Invalid reading." });
    }

    const attachment = accountId === null
      ? db.prepare(`
          SELECT a.filename, a.data, a.size_bytes
          FROM reading_attachments a
          WHERE a.reading_id = ?
        `).get(readingId)
      : db.prepare(`
          SELECT a.filename, a.data, a.size_bytes
          FROM reading_attachments a
          JOIN readings r ON r.id = a.reading_id
          WHERE a.reading_id = ? AND r.account_id = ?
        `).get(readingId, accountId);

    if (!attachment) {
      return res.status(404).json({ error: "No birth chart PDF is attached to this reading." });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${attachment.filename}"`);
    res.setHeader("Content-Length", attachment.size_bytes);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(attachment.data);
  }

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many sign-in attempts. Please wait a few minutes and try again." }
  });
  const paymentLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many checkout attempts. Please try again later." }
  });
  const readingLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many reading requests. Please try again later." }
  });

  app.get("/api/bootstrap", (req, res) => {
    res.json({
      csrfToken: req.sessionData.csrf_token,
      user: req.sessionData.account_id ? {
        id: req.sessionData.account_id,
        username: req.sessionData.username,
        email: req.sessionData.email,
        role: req.sessionData.role
      } : null,
      paypal: {
        clientId: config.paypalClientId,
        currency: config.paymentCurrency,
        environment: config.paypalEnvironment,
        configured: paypal.isConfigured()
      },
      services
    });
  });

  app.post("/api/readings/generate", readingLimiter, requireCsrf, async (req, res) => {
    if (!config.aiApiKey) {
      return res.status(503).json({ error: "Reading generation is not configured on this server yet." });
    }

    const body = req.body || {};
    const boundedText = (value, maxLength) => (
      typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
        ? value.trim()
        : null
    );
    const kind = body.kind;
    let prompt;

    if (kind === "single_card") {
      const cardName = boundedText(body.cardName, 100);
      const meaning = boundedText(body.meaning, 500);
      if (!cardName || !meaning) {
        return res.status(400).json({ error: "A valid tarot card and meaning are required." });
      }
      prompt = `You are a concise, thoughtful tarot guide. Explain the card ${cardName} in the context of its meaning: ${meaning}. Write two or three supportive sentences. Avoid certainty or predictions.`;
    } else if (kind === "spread") {
      const username = boundedText(body.username, 32);
      const category = boundedText(body.category, 40);
      const zodiac = boundedText(body.zodiac, 20);
      const lifePath = boundedText(String(body.lifePath ?? ""), 8);
      const context = boundedText(body.context || "Reflective guidance", 500);
      const cards = body.cards;
      if (
        !username
        || !category
        || !Array.isArray(cards)
        || cards.length !== 3
        || cards.some((card) => !card || !boundedText(card.name, 100) || !boundedText(card.meaning, 500))
      ) {
        return res.status(400).json({ error: "A seeker name, category, and three valid cards are required." });
      }
      const zodiacSigns = new Set(["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]);
      if (zodiac && !zodiacSigns.has(zodiac)) {
        return res.status(400).json({ error: "Choose a valid zodiac sign." });
      }
      const spread = cards.map((card, index) => `Card ${index + 1}: ${card.name} — ${card.meaning}`).join("\n");
      prompt = `Write a warm, reflective tarot reading for ${username}. Category: ${category}. ${body.subCategory ? `Focus: ${boundedText(body.subCategory, 60) || "general"}.` : ""} ${zodiac ? `Zodiac: ${zodiac}.` : ""} ${lifePath ? `Life path number: ${lifePath}.` : ""}\n${context}\n${spread}\nUse 250-350 words, avoid absolute predictions, and encourage practical reflection. End with exactly two additional lines: AI_SUMMARY: followed by a short spoken summary, then SORA_SCENE: followed by a brief cinematic scene description.`;
    } else if (kind === "zodiac") {
      const sign = boundedText(body.sign, 20);
      const signs = new Set(["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]);
      if (!sign || !signs.has(sign)) {
        return res.status(400).json({ error: "Choose a valid zodiac sign." });
      }
      prompt = `Write a short, uplifting Full Moon reflection for ${sign}. Use three or four sentences, encourage self-reflection, and avoid absolute predictions.`;
    } else {
      return res.status(400).json({ error: "Choose a supported reading type." });
    }

    try {
      const response = await fetch(config.aiApiUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.aiApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: config.aiModel,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.7,
          max_tokens: kind === "spread" ? 900 : 200
        })
      });
      const result = await response.json();
      if (!response.ok) {
        logger.error("Reading provider request failed:", response.status, result.error?.message || "Provider rejected the request.");
        return res.status(502).json({ error: "Reading generation is temporarily unavailable. Please try again." });
      }
      const text = result.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) {
        logger.error("Reading provider returned no reading text.");
        return res.status(502).json({ error: "The reading provider returned an empty response." });
      }
      res.json({ text: text.trim() });
    } catch (error) {
      logger.error("Reading provider request failed:", error.message);
      res.status(502).json({ error: "Reading generation is temporarily unavailable. Please try again." });
    }
  });

  app.post("/api/auth/login", authLimiter, requireCsrf, async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Enter your username and password." });
    }

    const user = db.prepare(`
      SELECT id, username, email, password_hash, role
      FROM users
      WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE
    `).get(username.trim(), username.trim());
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return res.status(401).json({ error: "The username or password is incorrect." });
    }

    rotateSession(req, res, user.id);
    res.json({ user: publicAccount(user) });
  });

  app.post("/api/auth/signup", authLimiter, requireCsrf, async (req, res) => {
    const { username, email, password, paypalOrderId, signupCode } = req.body || {};
    const hasPaypalOrderId = typeof paypalOrderId === "string" && paypalOrderId.length > 0;
    const hasSignupCode = typeof signupCode === "string" && signupCode.trim().length > 0;
    if (
      typeof username !== "string"
      || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)
      || !validEmail(email)
      || typeof password !== "string"
      || password.length < 12
      || password.length > 128
      || (paypalOrderId !== undefined && typeof paypalOrderId !== "string")
      || (signupCode !== undefined && typeof signupCode !== "string")
      || (hasPaypalOrderId && paypalOrderId.length > 128)
      || (hasSignupCode && signupCode.length > 64)
      || hasPaypalOrderId === hasSignupCode
    ) {
      return res.status(400).json({
        error: "Use a valid signup code or completed payment, a 3–32 character username, a valid email, and a password of at least 12 characters."
      });
    }

    const normalizedCode = hasSignupCode ? normalizeSignupCode(signupCode) : null;
    const codeHash = normalizedCode ? hashToken(normalizedCode) : null;
    if (hasSignupCode) {
      const code = codeHash && db.prepare(
        "SELECT code_hash FROM signup_codes WHERE code_hash = ? AND redeemed_at IS NULL"
      ).get(codeHash);
      if (!code) {
        return res.status(402).json({ error: "That signup code is invalid or has already been used." });
      }
    } else {
      const payment = db.prepare(
        "SELECT paypal_order_id, status, account_id FROM payment_orders WHERE paypal_order_id = ?"
      ).get(paypalOrderId);
      if (!payment || payment.status !== "COMPLETED" || payment.account_id !== null) {
        return res.status(402).json({ error: "A new, completed PayPal payment is required to create an account." });
      }
    }

    const passwordHash = await hashPassword(password);
    try {
      const createAccount = db.transaction(() => {
        const result = db.prepare(`
          INSERT INTO users (username, email, password_hash, role)
          VALUES (?, ?, ?, 'client')
        `).run(username.trim(), email.trim().toLowerCase(), passwordHash);
        const accountId = Number(result.lastInsertRowid);
        if (hasSignupCode) {
          const claimed = db.prepare(`
            UPDATE signup_codes
            SET redeemed_at = datetime('now'), redeemed_by = ?
            WHERE code_hash = ? AND redeemed_at IS NULL
          `).run(accountId, codeHash);
          if (claimed.changes !== 1) {
            throw new Error("SIGNUP_CODE_ALREADY_USED");
          }
          db.prepare(`
            INSERT INTO payment_orders
              (paypal_order_id, status, amount, currency, source, service_id, account_id, completed_at)
            VALUES (?, 'COMPLETED', '0.00', ?, 'admin_credit', 'admin-credit', ?, datetime('now'))
          `).run(`SIGNUP-CODE-CREDIT-${randomUUID()}`, config.paymentCurrency, accountId);
        } else {
          const claimed = db.prepare(`
            UPDATE payment_orders
            SET account_id = ?
            WHERE paypal_order_id = ? AND status = 'COMPLETED' AND account_id IS NULL
          `).run(accountId, paypalOrderId);
          if (claimed.changes !== 1) {
            throw new Error("PAYMENT_ALREADY_CLAIMED");
          }
        }
        return accountId;
      });

      const accountId = createAccount();
      const user = db.prepare(
        "SELECT id, username, email, role FROM users WHERE id = ?"
      ).get(accountId);
      rotateSession(req, res, accountId);
      res.status(201).json({ user: publicAccount(user) });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "That username or email is already registered." });
      }
      if (error.message === "PAYMENT_ALREADY_CLAIMED") {
        return res.status(409).json({ error: "This payment has already been used to create an account." });
      }
      if (error.message === "SIGNUP_CODE_ALREADY_USED") {
        return res.status(409).json({ error: "That signup code has already been used." });
      }
      throw error;
    }
  });

  app.post("/api/auth/logout", requireCsrf, (req, res) => {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(req.sessionData.token_hash);
    const anonymousSession = createSession();
    res.cookie(SESSION_COOKIE, anonymousSession.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: config.nodeEnv === "production",
      path: "/",
      maxAge: SESSION_TTL_SECONDS * 1000
    });
    res.json({ csrfToken: anonymousSession.csrfToken });
  });

  app.get("/api/readings", requireClient, (req, res) => {
    const readings = db.prepare(`
      SELECT r.id, r.payment_order_id, r.title, r.payload, r.created_at, r.updated_at,
             EXISTS(
               SELECT 1 FROM reading_attachments a WHERE a.reading_id = r.id
             ) AS has_birth_chart_pdf,
             (
               SELECT a.filename FROM reading_attachments a WHERE a.reading_id = r.id
             ) AS birth_chart_pdf_filename
      FROM readings r
      WHERE r.account_id = ?
      ORDER BY updated_at DESC
    `).all(req.sessionData.account_id).map((reading) => ({
      id: reading.id,
      paymentOrderId: reading.payment_order_id,
      title: reading.title,
      createdAt: reading.created_at,
      updatedAt: reading.updated_at,
      hasBirthChartPdf: Boolean(reading.has_birth_chart_pdf),
      birthChartPdfFilename: reading.birth_chart_pdf_filename,
      ...JSON.parse(reading.payload)
    }));

    const purchases = db.prepare(`
      SELECT p.paypal_order_id, p.status, p.amount, p.currency, p.source,
             p.service_id, p.fulfillment_status,
             p.completed_at,
             CASE WHEN r.id IS NULL THEN 0 ELSE 1 END AS has_reading
      FROM payment_orders p
      LEFT JOIN readings r ON r.payment_order_id = p.paypal_order_id
      WHERE p.account_id = ?
      ORDER BY p.created_at DESC
    `).all(req.sessionData.account_id).map((purchase) => ({
      orderId: purchase.paypal_order_id,
      status: purchase.status,
      amount: purchase.amount,
      currency: purchase.currency,
      source: purchase.source,
      serviceId: purchase.service_id,
      serviceName: getService(purchase.service_id)?.name || "Reading credit",
      readingAssignable: getService(purchase.service_id)?.readingAssignable ?? true,
      fulfillmentStatus: purchase.fulfillment_status,
      completedAt: purchase.completed_at,
      hasReading: Boolean(purchase.has_reading)
    }));

    res.json({ readings, purchases });
  });

  app.get("/api/readings/:id/birth-chart-pdf", requireClient, (req, res) => {
    sendBirthChartPdf(res, Number(req.params.id), req.sessionData.account_id);
  });

  app.post("/api/paypal/orders", paymentLimiter, requireCsrf, async (req, res) => {
    if (!paypal.isConfigured()) {
      return res.status(503).json({ error: "PayPal is not configured on this server yet." });
    }
    if (req.sessionData.role === "admin") {
      return res.status(403).json({ error: "Administrator accounts cannot purchase client readings." });
    }
    if (req.body?.accountPurchase && req.sessionData.role !== "client") {
      return res.status(401).json({ error: "Sign in again before purchasing another reading." });
    }
    const service = getService(req.body?.serviceId);
    if (!service) {
      return res.status(400).json({ error: "Choose an available reading service." });
    }

    try {
      const order = await paypal.createOrder({
        amount: service.amount,
        currency: service.currency,
        description: service.name,
        serviceId: service.id
      });
      if (!order.id) {
        throw new Error("PayPal did not return an order ID.");
      }

      db.prepare(`
        INSERT INTO payment_orders
          (paypal_order_id, status, amount, currency, service_id, account_id)
        VALUES (?, 'CREATED', ?, ?, ?, ?)
      `).run(
        order.id,
        service.amount,
        service.currency,
        service.id,
        req.sessionData.role === "client" ? req.sessionData.account_id : null
      );
      res.status(201).json({
        id: order.id,
        serviceId: service.id,
        serviceName: service.name,
        amount: service.amount,
        currency: service.currency
      });
    } catch (error) {
      logger.error("PayPal order creation failed:", error.message);
      res.status(502).json({ error: "PayPal could not start checkout. Please try again." });
    }
  });

  app.post("/api/paypal/orders/:orderId/capture", paymentLimiter, requireCsrf, async (req, res) => {
    if (!paypal.isConfigured()) {
      return res.status(503).json({ error: "PayPal is not configured on this server yet." });
    }

    const orderId = req.params.orderId;
    const payment = db.prepare(
      "SELECT * FROM payment_orders WHERE paypal_order_id = ?"
    ).get(orderId);
    if (!payment) {
      return res.status(404).json({ error: "The PayPal order was not found." });
    }
    if (req.sessionData.role === "admin") {
      return res.status(403).json({ error: "Administrator accounts cannot capture client purchases." });
    }
    if (payment.account_id && payment.account_id !== req.sessionData.account_id) {
      return res.status(403).json({ error: "This payment belongs to another account." });
    }
    if (payment.status === "COMPLETED") {
      if (!payment.account_id && req.sessionData.role === "client") {
        db.prepare(`
          UPDATE payment_orders SET account_id = ?
          WHERE paypal_order_id = ? AND account_id IS NULL
        `).run(req.sessionData.account_id, orderId);
      }
      return res.json({ status: "COMPLETED", orderId, serviceId: payment.service_id });
    }

    try {
      const result = await paypal.captureOrder(orderId);
      const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
      const capturedAmount = capture?.amount || result.purchase_units?.[0]?.amount;
      if (
        result.status !== "COMPLETED"
        || !capture
        || capture.status !== "COMPLETED"
        || capturedAmount?.value !== payment.amount
        || capturedAmount?.currency_code !== payment.currency
      ) {
        return res.status(402).json({ error: "PayPal has not confirmed the full payment." });
      }

      db.prepare(`
        UPDATE payment_orders
        SET status = 'COMPLETED', capture_id = COALESCE(capture_id, ?),
            completed_at = COALESCE(completed_at, datetime('now')),
            account_id = COALESCE(account_id, ?)
        WHERE paypal_order_id = ? AND status IN ('CREATED', 'COMPLETED')
      `).run(
        capture.id,
        req.sessionData.role === "client" ? req.sessionData.account_id : null,
        orderId
      );
      res.json({ status: "COMPLETED", orderId, serviceId: payment.service_id });
    } catch (error) {
      logger.error("PayPal capture failed:", error.message);
      res.status(502).json({ error: "PayPal could not confirm the payment. Please contact support before retrying." });
    }
  });

  app.post("/api/paypal/webhook", async (req, res) => {
    if (!config.paypalWebhookId || !paypal.isConfigured()) {
      return res.status(503).json({ error: "PayPal webhook verification is not configured." });
    }

    try {
      const verification = await paypal.verifyWebhook({
        authAlgo: req.get("paypal-auth-algo"),
        certUrl: req.get("paypal-cert-url"),
        transmissionId: req.get("paypal-transmission-id"),
        transmissionSig: req.get("paypal-transmission-sig"),
        transmissionTime: req.get("paypal-transmission-time")
      }, req.body);
      if (verification.verification_status !== "SUCCESS") {
        return res.status(400).json({ error: "PayPal webhook signature is invalid." });
      }

      if (req.body.event_type === "PAYMENT.CAPTURE.COMPLETED") {
        const capture = req.body.resource;
        const orderId = capture?.supplementary_data?.related_ids?.order_id;
        const payment = orderId && db.prepare(
          "SELECT * FROM payment_orders WHERE paypal_order_id = ?"
        ).get(orderId);
        if (payment) {
          if (
            capture.amount?.value !== payment.amount
            || capture.amount?.currency_code !== payment.currency
          ) {
            return res.status(400).json({ error: "The captured amount does not match the order." });
          }
          db.prepare(`
            UPDATE payment_orders
            SET status = 'COMPLETED', capture_id = ?, completed_at = datetime('now')
            WHERE paypal_order_id = ? AND status = 'CREATED'
          `).run(capture.id, orderId);
        }
      }

      res.sendStatus(200);
    } catch (error) {
      logger.error("PayPal webhook verification failed:", error.message);
      res.status(502).json({ error: "The PayPal webhook could not be verified." });
    }
  });

  app.post("/api/admin/signup-codes", requireCsrf, requireAdmin, (req, res) => {
    const codes = Array.from({ length: 5 }, () => newSignupCode());
    const storeCodes = db.transaction(() => {
      const insert = db.prepare("INSERT INTO signup_codes (code_hash) VALUES (?)");
      for (const code of codes) insert.run(hashToken(normalizeSignupCode(code)));
    });
    storeCodes();
    res.status(201).json({ codes });
  });

  app.post("/api/admin/clients", requireCsrf, requireAdmin, async (req, res) => {
    const { username, email, password } = req.body || {};
    if (
      typeof username !== "string"
      || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)
      || !validEmail(email)
      || typeof password !== "string"
      || password.length < 12
      || password.length > 128
    ) {
      return res.status(400).json({
        error: "Use a 3–32 character username, a valid email, and a password of at least 12 characters."
      });
    }

    const passwordHash = await hashPassword(password);
    const creditId = `ADMIN-CREDIT-${randomUUID()}`;
    try {
      const createClient = db.transaction(() => {
        const user = db.prepare(`
          INSERT INTO users (username, email, password_hash, role)
          VALUES (?, ?, ?, 'client')
        `).run(username.trim(), email.trim().toLowerCase(), passwordHash);
        const accountId = Number(user.lastInsertRowid);
        db.prepare(`
          INSERT INTO payment_orders
            (paypal_order_id, status, amount, currency, source, service_id, account_id, completed_at)
          VALUES (?, 'COMPLETED', '0.00', ?, 'admin_credit', 'admin-credit', ?, datetime('now'))
        `).run(creditId, config.paymentCurrency, accountId);
        return accountId;
      });

      const accountId = createClient();
      res.status(201).json({
        id: accountId,
        username: username.trim(),
        email: email.trim().toLowerCase(),
        creditId
      });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "That username or email is already registered." });
      }
      throw error;
    }
  });

  app.get("/api/admin/clients", requireAdmin, (req, res) => {
    const clients = db.prepare(`
      SELECT u.id, u.username, u.email, u.created_at,
        (SELECT COUNT(*) FROM payment_orders p
          WHERE p.account_id = u.id AND p.status = 'COMPLETED') AS completed_purchases,
        (SELECT COUNT(*) FROM payment_orders p
          LEFT JOIN readings r ON r.payment_order_id = p.paypal_order_id
          WHERE p.account_id = u.id AND p.status = 'COMPLETED' AND r.id IS NULL
            AND p.service_id IN ('automated-extended-reading', 'live-chat-extended-reading',
                                 'recorded-live-presentation', 'admin-credit')) AS available_readings
      FROM users u
      WHERE u.role = 'client'
      ORDER BY u.created_at DESC
    `).all();
    res.json({ clients });
  });

  app.get("/api/admin/purchases", requireAdmin, (req, res) => {
    const email = req.query.email;
    if (!validEmail(email)) {
      return res.status(400).json({ error: "Choose a client with a valid email address." });
    }

    const client = db.prepare(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE AND role = 'client'"
    ).get(email);
    if (!client) {
      return res.json({ purchases: [] });
    }

    const purchases = db.prepare(`
      SELECT p.paypal_order_id, p.amount, p.currency, p.completed_at, p.source,
             p.service_id, p.fulfillment_status,
             r.id AS reading_id, r.title AS reading_title
      FROM payment_orders p
      LEFT JOIN readings r ON r.payment_order_id = p.paypal_order_id
      WHERE p.account_id = ? AND p.status = 'COMPLETED'
      ORDER BY p.completed_at DESC
    `).all(client.id).map((purchase) => ({
      orderId: purchase.paypal_order_id,
      amount: purchase.amount,
      currency: purchase.currency,
      source: purchase.source,
      serviceId: purchase.service_id,
      serviceName: getService(purchase.service_id)?.name || "Complimentary reading credit",
      readingAssignable: getService(purchase.service_id)?.readingAssignable ?? true,
      fulfillmentStatus: purchase.fulfillment_status,
      completedAt: purchase.completed_at,
      readingId: purchase.reading_id,
      readingTitle: purchase.reading_title
    }));
    res.json({ purchases });
  });

  app.get("/api/admin/orders", requireAdmin, (req, res) => {
    const orders = db.prepare(`
      SELECT p.paypal_order_id, p.amount, p.currency, p.completed_at, p.source,
             p.service_id, p.fulfillment_status, u.username, u.email,
             r.id AS reading_id, r.title AS reading_title
      FROM payment_orders p
      LEFT JOIN users u ON u.id = p.account_id
      LEFT JOIN readings r ON r.payment_order_id = p.paypal_order_id
      WHERE p.status = 'COMPLETED'
      ORDER BY p.completed_at DESC, p.created_at DESC
    `).all().map((order) => ({
      orderId: order.paypal_order_id,
      amount: order.amount,
      currency: order.currency,
      source: order.source,
      serviceId: order.service_id,
      serviceName: getService(order.service_id)?.name || "Complimentary reading credit",
      readingAssignable: getService(order.service_id)?.readingAssignable ?? true,
      fulfillmentStatus: order.fulfillment_status,
      completedAt: order.completed_at,
      username: order.username,
      email: order.email,
      readingId: order.reading_id,
      readingTitle: order.reading_title
    }));
    res.json({ orders });
  });

  app.patch("/api/admin/orders/:orderId/fulfillment", requireCsrf, requireAdmin, (req, res) => {
    const { status } = req.body || {};
    if (!["pending", "in_progress", "fulfilled"].includes(status)) {
      return res.status(400).json({ error: "Choose a valid fulfillment status." });
    }

    const result = db.prepare(`
      UPDATE payment_orders
      SET fulfillment_status = ?
      WHERE paypal_order_id = ? AND status = 'COMPLETED'
    `).run(status, req.params.orderId);
    if (result.changes !== 1) {
      return res.status(404).json({ error: "The completed order could not be found." });
    }
    res.json({ orderId: req.params.orderId, fulfillmentStatus: status });
  });

  app.get("/api/admin/readings", requireAdmin, (req, res) => {
    const readings = db.prepare(`
      SELECT r.id, r.title, r.payload, r.payment_order_id, r.updated_at,
             u.username, u.email,
             EXISTS(
               SELECT 1 FROM reading_attachments a WHERE a.reading_id = r.id
             ) AS has_birth_chart_pdf,
             (
               SELECT a.filename FROM reading_attachments a WHERE a.reading_id = r.id
             ) AS birth_chart_pdf_filename
      FROM readings r
      JOIN users u ON u.id = r.account_id
      ORDER BY r.updated_at DESC
    `).all().map((reading) => ({
      id: reading.id,
      title: reading.title,
      payload: JSON.parse(reading.payload),
      paymentOrderId: reading.payment_order_id,
      updatedAt: reading.updated_at,
      username: reading.username,
      email: reading.email,
      hasBirthChartPdf: Boolean(reading.has_birth_chart_pdf),
      birthChartPdfFilename: reading.birth_chart_pdf_filename
    }));
    res.json({ readings });
  });

  app.get("/api/admin/readings/:id", requireAdmin, (req, res) => {
    const reading = db.prepare(`
      SELECT r.id, r.account_id, r.payment_order_id, r.title, r.payload, u.email,
             EXISTS(
               SELECT 1 FROM reading_attachments a WHERE a.reading_id = r.id
             ) AS has_birth_chart_pdf,
             (
               SELECT a.filename FROM reading_attachments a WHERE a.reading_id = r.id
             ) AS birth_chart_pdf_filename
      FROM readings r JOIN users u ON u.id = r.account_id
      WHERE r.id = ?
    `).get(Number(req.params.id));
    if (!reading) {
      return res.status(404).json({ error: "The reading was not found." });
    }
    res.json({
      id: reading.id,
      accountId: reading.account_id,
      paymentOrderId: reading.payment_order_id,
      email: reading.email,
      title: reading.title,
      hasBirthChartPdf: Boolean(reading.has_birth_chart_pdf),
      birthChartPdfFilename: reading.birth_chart_pdf_filename,
      ...JSON.parse(reading.payload)
    });
  });

  app.get("/api/admin/readings/:id/birth-chart-pdf", requireAdmin, (req, res) => {
    sendBirthChartPdf(res, Number(req.params.id));
  });

  app.put(
    "/api/admin/readings/:id/birth-chart-pdf",
    requireCsrf,
    requireAdmin,
    express.raw({ type: "application/pdf", limit: MAX_BIRTH_CHART_PDF_BYTES }),
    (req, res) => {
      const readingId = Number(req.params.id);
      if (!Number.isSafeInteger(readingId) || readingId < 1) {
        return res.status(400).json({ error: "Invalid reading." });
      }

      const reading = db.prepare("SELECT id FROM readings WHERE id = ?").get(readingId);
      if (!reading) {
        return res.status(404).json({ error: "The reading was not found." });
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: "Choose a PDF file to upload." });
      }
      if (req.body.length > MAX_BIRTH_CHART_PDF_BYTES) {
        return res.status(413).json({ error: "PDF files must be 10 MB or smaller." });
      }
      if (req.get("content-type") !== "application/pdf" || req.body.subarray(0, 5).toString("ascii") !== "%PDF-") {
        return res.status(415).json({ error: "Upload a valid PDF file." });
      }

      let requestedFilename;
      try {
        requestedFilename = decodeURIComponent(req.get("x-file-name") || "birth-chart.pdf");
      } catch {
        return res.status(400).json({ error: "The PDF filename is invalid." });
      }
      const filename = path.basename(requestedFilename.replace(/\\/g, "/"))
        .replace(/[^\w .()-]/g, "_")
        .slice(0, 120);
      if (!filename.toLowerCase().endsWith(".pdf")) {
        return res.status(400).json({ error: "The uploaded file must have a .pdf extension." });
      }

      db.prepare(`
        INSERT INTO reading_attachments (reading_id, filename, content_type, data, size_bytes)
        VALUES (?, ?, 'application/pdf', ?, ?)
        ON CONFLICT(reading_id) DO UPDATE SET
          filename = excluded.filename,
          content_type = excluded.content_type,
          data = excluded.data,
          size_bytes = excluded.size_bytes,
          updated_at = datetime('now')
      `).run(readingId, filename, req.body, req.body.length);

      res.status(200).json({ filename, sizeBytes: req.body.length });
    }
  );

  app.post("/api/admin/readings", requireCsrf, requireAdmin, (req, res) => {
    const { id, email, paymentOrderId, title, payload } = req.body || {};
    if (
      typeof title !== "string"
      || !title.trim()
      || title.trim().length > 160
      || !payload
      || typeof payload !== "object"
      || Array.isArray(payload)
      || JSON.stringify(payload).length > 900_000
    ) {
      return res.status(400).json({ error: "Enter a reading title and valid reading details." });
    }

    if (id !== undefined && id !== null) {
      const update = db.prepare(`
        UPDATE readings
        SET title = ?, payload = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(title.trim(), JSON.stringify(payload), Number(id));
      if (update.changes !== 1) {
        return res.status(404).json({ error: "The reading was not found." });
      }
      return res.json({ id: Number(id) });
    }

    if (!validEmail(email) || typeof paymentOrderId !== "string") {
      return res.status(400).json({ error: "Select a client and one of their unused paid purchases." });
    }

    const account = db.prepare(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE AND role = 'client'"
    ).get(email);
    const purchase = account && db.prepare(`
      SELECT p.paypal_order_id, p.service_id
      FROM payment_orders p
      LEFT JOIN readings r ON r.payment_order_id = p.paypal_order_id
      WHERE p.paypal_order_id = ?
        AND p.account_id = ?
        AND p.status = 'COMPLETED'
        AND r.id IS NULL
    `).get(paymentOrderId, account.id);
    if (!purchase) {
      return res.status(409).json({ error: "That paid purchase is already assigned or does not belong to this client." });
    }
    if (purchase.service_id !== "admin-credit" && !getService(purchase.service_id)?.readingAssignable) {
      return res.status(409).json({ error: "This service is fulfilled separately and cannot be assigned as a reading." });
    }

    try {
      const result = db.prepare(`
        INSERT INTO readings (account_id, payment_order_id, title, payload)
        VALUES (?, ?, ?, ?)
      `).run(account.id, paymentOrderId, title.trim(), JSON.stringify(payload));
      res.status(201).json({ id: Number(result.lastInsertRowid) });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "That purchase already has a reading assigned." });
      }
      throw error;
    }
  });

  app.get("/admin", (req, res) => {
    res.sendFile(path.join(rootDirectory, "admin.html"));
  });
  app.get("/admin/orders", (req, res) => {
    res.sendFile(path.join(rootDirectory, "admin.html"));
  });
  app.get("/readings", (req, res) => {
    const frontendEntry = path.join(frontendDirectory, "index.html");
    if (!fs.existsSync(frontendEntry)) {
      return res.status(503).send("The 3rdEye web app has not been built. Run npm run build first.");
    }
    res.sendFile(frontendEntry);
  });
  app.get("/", (req, res) => {
    const frontendEntry = path.join(frontendDirectory, "index.html");
    if (!fs.existsSync(frontendEntry)) {
      return res.status(503).send("The 3rdEye web app has not been built. Run npm run build first.");
    }
    res.sendFile(frontendEntry);
  });

  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: "API endpoint not found." });
    }
    const frontendEntry = path.join(frontendDirectory, "index.html");
    if (fs.existsSync(frontendEntry) && !path.extname(req.path)) {
      return res.sendFile(frontendEntry);
    }
    res.status(404).send("Not found");
  });

  app.use((error, req, res, next) => {
    logger.error("Unhandled request error:", error);
    if (res.headersSent) {
      return next(error);
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "PDF files must be 10 MB or smaller." });
    }
    res.status(500).json({ error: "The server could not complete the request." });
  });

  return app;
}

async function start() {
  const config = readConfig();
  const db = openDatabase(config.databasePath);

  if (config.adminUsername || config.adminEmail || config.adminPassword) {
    if (!config.adminUsername || !config.adminEmail || !config.adminPassword) {
      throw new Error("Set ADMIN_USERNAME, ADMIN_EMAIL, and ADMIN_PASSWORD together.");
    }
    if (
      !/^[a-zA-Z0-9_.-]{3,32}$/.test(config.adminUsername)
      || !validEmail(config.adminEmail)
      || config.adminPassword.length < 12
      || config.adminPassword.length > 128
    ) {
      throw new Error("Use a valid admin username/email and a password between 12 and 128 characters.");
    }
    createAdminSeeder(db, {
      username: config.adminUsername,
      email: config.adminEmail,
      passwordHash: await hashPassword(config.adminPassword)
    });
  }

  const paypal = createPayPalClient({
    clientId: config.paypalClientId,
    clientSecret: config.paypalClientSecret,
    environment: config.paypalEnvironment,
    webhookId: config.paypalWebhookId
  });
  const app = createApplication({ db, config, paypal });
  const server = app.listen(config.port, () => {
    console.log(`3rdEye web app listening on http://localhost:${config.port}`);
    if (!paypal.isConfigured()) {
      console.warn("PayPal is not configured. Add sandbox credentials to .env to enable checkout.");
    }
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      server.close(() => {
        db.close();
        process.exit(0);
      });
    });
  }
}

export { createApplication, readConfig };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
