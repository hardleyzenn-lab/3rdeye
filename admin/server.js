import dotenv from "dotenv";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase, createAdminSeeder, createDemoClientSeeder } from "./src/database.js";
import { getService, services } from "./src/catalog.js";
import { createPayPalClient } from "./src/paypal.js";
import { City, Country, State } from "country-state-city";
import { createEmailSender } from "./src/email.js";
import { DataImportError, mergeClientData } from "./src/data-import.js";
import {
  hashPassword,
  hashToken,
  newSignupCode,
  newVerificationCode,
  newOpaqueToken,
  normalizeSignupCode,
  validClientPassword,
  validEmail,
  verifyPassword,
  verifyTokenHash
} from "./src/security.js";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(rootDirectory, ".env") });
const frontendDirectory = path.resolve(rootDirectory, "../dist");
const SESSION_COOKIE = "extended_reading_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const MAX_BIRTH_CHART_PDF_BYTES = 10 * 1024 * 1024;
const MAX_FREE_THREE_CARD_READINGS = 5;
const RECOVERY_CODE_TTL_SECONDS = 15 * 60;
const MAX_RECOVERY_CODE_ATTEMPTS = 5;
const THREE_CARD_CATEGORIES = new Set(["love", "career", "money", "general"]);

function validPastDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime())
    && parsed.toISOString().slice(0, 10) === value
    && value <= new Date().toISOString().slice(0, 10);
}

let cityDirectory;
function getCityDirectory() {
  if (cityDirectory) return cityDirectory;

  const countries = new Map(Country.getAllCountries().map((country) => [country.isoCode, country.name]));
  const states = new Map(State.getAllStates().map((state) => [
    `${state.countryCode}:${state.isoCode}`,
    state.name
  ]));
  cityDirectory = City.getAllCities().flatMap((city, index) => {
    const latitude = Number(city.latitude);
    const longitude = Number(city.longitude);
    const country = countries.get(city.countryCode);
    if (!city.name || !country || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return [];
    }

    const region = states.get(`${city.countryCode}:${city.stateCode}`) || "";
    const label = [city.name, region, country].filter(Boolean).join(", ");
    return [{
      id: `city-${index}`,
      name: city.name,
      region,
      country,
      label,
      latitude,
      longitude,
      searchText: `${city.name} ${region} ${country}`.toLowerCase()
    }];
  });
  return cityDirectory;
}

function getProviderText(result) {
  const content = result?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && typeof part.text === "string" && (!part.type || part.type === "text"))
    .map((part) => part.text)
    .join("")
    .trim();
}

function usesGroqGptOss(config) {
  try {
    return new URL(config.aiApiUrl).hostname === "api.groq.com"
      && /^openai\/gpt-oss-(20b|120b)$/i.test(config.aiModel);
  } catch {
    return false;
  }
}

function getThreeCardReadingQuota(db, accountId) {
  const hasCredit = Boolean(db.prepare(`
    SELECT 1
    FROM payment_orders
    WHERE account_id = ? AND status = 'COMPLETED'
    LIMIT 1
  `).get(accountId));
  const saved = db.prepare(`
    SELECT COUNT(*) AS count
    FROM three_card_readings
    WHERE account_id = ?
  `).get(accountId).count;
  return {
    saved,
    limit: hasCredit ? null : MAX_FREE_THREE_CARD_READINGS,
    unlimited: hasCredit
  };
}

function getReadingProfile(db, accountId) {
  const savedProfile = db.prepare(`
    SELECT date_of_birth, full_birth_name, married_name, birth_time, location,
           location_id, location_latitude, location_longitude, consent
    FROM reading_profiles
    WHERE account_id = ?
  `).get(accountId);

  if (savedProfile) {
    return {
      date_of_birth: savedProfile.date_of_birth,
      full_birth_name: savedProfile.full_birth_name,
      married_name: savedProfile.married_name,
      birth_time: savedProfile.birth_time,
      location: savedProfile.location,
      locationId: savedProfile.location_id,
      locationCoordinates: {
        latitude: savedProfile.location_latitude,
        longitude: savedProfile.location_longitude
      },
      consent: Boolean(savedProfile.consent)
    };
  }

  const legacyReading = db.prepare(`
    SELECT payload
    FROM three_card_readings
    WHERE account_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `).get(accountId);

  if (!legacyReading) return null;
  const payload = JSON.parse(legacyReading.payload);
  if (
    !payload.date_of_birth
    && !payload.location
    && !payload.full_birth_name
    && !payload.married_name
    && !payload.birth_time
  ) {
    return null;
  }

  return {
    date_of_birth: payload.date_of_birth || "",
    full_birth_name: payload.full_birth_name || "",
    married_name: payload.married_name || "",
    birth_time: payload.birth_time || "Unknown",
    location: payload.location || "",
    locationId: payload.locationId || "",
    locationCoordinates: payload.locationCoordinates || null,
    consent: payload.consent !== false
  };
}

function saveReadingProfile(db, accountId, profile, location) {
  db.prepare(`
    INSERT INTO reading_profiles (
      account_id, date_of_birth, full_birth_name, married_name, birth_time,
      location, location_id, location_latitude, location_longitude, consent, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
    ON CONFLICT(account_id) DO UPDATE SET
      date_of_birth = excluded.date_of_birth,
      full_birth_name = excluded.full_birth_name,
      married_name = excluded.married_name,
      birth_time = excluded.birth_time,
      location = excluded.location,
      location_id = excluded.location_id,
      location_latitude = excluded.location_latitude,
      location_longitude = excluded.location_longitude,
      consent = excluded.consent,
      updated_at = datetime('now')
  `).run(
    accountId,
    profile.date_of_birth,
    profile.full_birth_name,
    profile.married_name,
    profile.birth_time,
    location.label,
    location.id,
    location.latitude,
    location.longitude
  );
}

function readConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || "development";
  const aiApiKey = env.AI_API_KEY || "";
  const groqKeyDefault = aiApiKey.startsWith("gsk_");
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

  const emailMode = env.EMAIL_MODE || (nodeEnv === "production" ? "smtp" : "mock");
  if (!["smtp", "mock"].includes(emailMode) || (nodeEnv === "production" && emailMode === "mock")) {
    throw new Error("EMAIL_MODE must be smtp in production; mock email is development-only.");
  }
  if (
    env.DEMO_CLIENT_ENABLED !== undefined
    && !["true", "false"].includes(env.DEMO_CLIENT_ENABLED)
  ) {
    throw new Error("DEMO_CLIENT_ENABLED must be either true or false.");
  }
  const demoClientEnabled = env.DEMO_CLIENT_ENABLED === undefined
    ? nodeEnv !== "production" && env.npm_lifecycle_event === "dev"
    : env.DEMO_CLIENT_ENABLED === "true";
  if (nodeEnv === "production" && demoClientEnabled) {
    throw new Error("DEMO_CLIENT_ENABLED cannot be enabled in production.");
  }
  const smtpPort = Number(env.SMTP_PORT || "587");
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    throw new Error("SMTP_PORT must be a valid port number.");
  }
  const dataImportSecret = env.DATA_IMPORT_SECRET || "";
  if (dataImportSecret && !/^[a-f0-9]{64}$/i.test(dataImportSecret)) {
    throw new Error("DATA_IMPORT_SECRET must be a 64-character hexadecimal value.");
  }

  return {
    port: Number(env.PORT || 3000),
    nodeEnv,
    databasePath: path.resolve(path.dirname(rootDirectory), env.DATABASE_PATH || "data/extended-reading.sqlite"),
    paymentAmount: amount.toFixed(2),
    paymentCurrency: currency,
    paypalEnvironment,
    aiApiKey,
    aiApiUrl: env.AI_API_URL || (groqKeyDefault
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions"),
    aiModel: env.AI_MODEL || (groqKeyDefault ? "openai/gpt-oss-20b" : "gpt-4o-mini"),
    paypalClientId: env.PAYPAL_CLIENT_ID || "",
    paypalClientSecret: env.PAYPAL_CLIENT_SECRET || "",
    paypalWebhookId: env.PAYPAL_WEBHOOK_ID || "",
    emailMode,
    emailFrom: env.EMAIL_FROM || "",
    smtpHost: env.SMTP_HOST || "",
    smtpPort,
    smtpSecure: env.SMTP_SECURE === "true",
    smtpUser: env.SMTP_USER || "",
    smtpPass: env.SMTP_PASS || "",
    publicAppUrl: env.PUBLIC_APP_URL || "",
    demoClientEnabled,
    dataImportSecret,
    adminUsername: env.ADMIN_USERNAME || "",
    adminEmail: env.ADMIN_EMAIL || "",
    adminPassword: env.ADMIN_PASSWORD || ""
  };
}

function getPublicAppUrl(req, config) {
  let baseUrl = config.publicAppUrl;
  if (!baseUrl && config.nodeEnv === "production") {
    const requestOrigin = req.get("origin");
    const serverOrigin = `${req.protocol}://${req.get("host")}`;
    if (requestOrigin !== serverOrigin) {
      throw new Error("Set PUBLIC_APP_URL or use the same-origin checkout endpoint.");
    }
    baseUrl = serverOrigin;
  } else if (!baseUrl) {
    const requestOrigin = req.get("origin");
    if (requestOrigin) {
      const originUrl = new URL(requestOrigin);
      if (
        !["http:", "https:"].includes(originUrl.protocol)
        || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(originUrl.hostname)
      ) {
        throw new Error("Development checkout redirects must use a loopback origin.");
      }
      baseUrl = originUrl.origin;
    } else {
      baseUrl = `http://localhost:${config.port || 3000}`;
    }
  }

  const parsedUrl = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(parsedUrl.protocol)
    || parsedUrl.username
    || parsedUrl.password
    || parsedUrl.search
    || parsedUrl.hash
    || (config.nodeEnv === "production" && parsedUrl.protocol !== "https:")
  ) {
    throw new Error("PUBLIC_APP_URL must be an HTTPS URL in production without credentials, query, or fragment.");
  }
  return parsedUrl.href.endsWith("/") ? parsedUrl.href : `${parsedUrl.href}/`;
}

function getPayPalApprovalUrl(order, config) {
  const href = order.links?.find((link) => link.rel === "approve")?.href;
  if (typeof href !== "string") {
    throw new Error("PayPal did not return an approval link.");
  }

  const url = new URL(href);
  const expectedHost = config.paypalEnvironment === "live"
    ? "www.paypal.com"
    : "www.sandbox.paypal.com";
  if (url.protocol !== "https:" || url.hostname !== expectedHost) {
    throw new Error("PayPal returned an unexpected approval link.");
  }
  return url.href;
}

function createApplication({
  db,
  config,
  paypal,
  logger = console,
  emailSender = createEmailSender(config),
  fetchImpl = globalThis.fetch
}) {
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

  app.post(
    "/api/admin/data-import",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 3,
      standardHeaders: "draft-8",
      legacyHeaders: false
    }),
    (req, res, next) => {
      if (config.nodeEnv !== "production" || !config.dataImportSecret) {
        return res.sendStatus(404);
      }
      const authorization = req.get("authorization") || "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      const provided = Buffer.from(token);
      const expected = Buffer.from(config.dataImportSecret);
      if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
        return res.status(401).json({ error: "Import authorization failed." });
      }
      next();
    },
    express.json({ limit: "50mb" }),
    (req, res) => {
      try {
        const imported = mergeClientData(db, req.body);
        res.status(201).json({ imported });
      } catch (error) {
        if (error instanceof DataImportError) {
          return res.status(error.status).json({ error: error.message });
        }
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          return res.status(409).json({ error: "Imported data conflicts with an existing live record." });
        }
        throw error;
      }
    }
  );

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
  const locationSearchLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many location searches. Please wait and try again." }
  });
  const recoveryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many recovery attempts. Please wait and try again." }
  });
  const helpRequestLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 3,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many help requests. Please try again later." }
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

  app.get("/api/locations/search", locationSearchLimiter, (req, res) => {
    const rawQuery = req.query.q;
    if (typeof rawQuery !== "string") {
      return res.status(400).json({ error: "Enter a city to search." });
    }
    const query = rawQuery.trim().toLowerCase().replace(/[,]+/g, " ").replace(/\s+/g, " ");
    if (query.length < 2 || query.length > 80) {
      return res.status(400).json({ error: "Search with 2–80 characters." });
    }

    const compareMatches = (left, right) => (
      left.score - right.score || left.location.label.localeCompare(right.location.label)
    );
    const matches = [];
    for (const location of getCityDirectory()) {
      if (!location.searchText.includes(query)) continue;
      const name = location.name.toLowerCase();
      const score = name === query ? 0 : name.startsWith(query) ? 1 : location.label.toLowerCase().startsWith(query) ? 2 : 3;
      const match = { location, score };
      if (matches.length < 20) {
        matches.push(match);
        if (matches.length === 20) matches.sort(compareMatches);
      } else if (compareMatches(match, matches[19]) < 0) {
        matches[19] = match;
        matches.sort(compareMatches);
      }
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json({
      locations: matches.map(({ location }) => ({
        id: location.id,
        name: location.name,
        region: location.region,
        country: location.country,
        label: location.label,
        latitude: location.latitude,
        longitude: location.longitude
      }))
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
      let text = "";
      let result;
      const groqGptOss = usesGroqGptOss(config);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await fetchImpl(config.aiApiUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.aiApiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: config.aiModel,
            messages: [{ role: "user", content: prompt }],
            temperature: 0.7,
            ...(groqGptOss
              ? {
                  max_completion_tokens: kind === "spread" ? (attempt === 0 ? 1600 : 3000) : 400,
                  reasoning_effort: "low"
                }
              : { max_tokens: kind === "spread" ? 900 : 200 })
          })
        });
        result = await response.json();
        if (!response.ok) {
          const providerMessage = typeof result.error?.message === "string"
            ? result.error.message.trim().slice(0, 300)
            : "Provider rejected the request.";
          logger.error("Reading provider request failed:", response.status, providerMessage);
          return res.status(502).json({
            error: `Reading generation is temporarily unavailable (provider ${response.status}: ${providerMessage})`
          });
        }
        text = getProviderText(result);
        if (text) break;
      }

      if (!text) {
        logger.error(
          "Reading provider returned no reading text after retry.",
          result?.choices?.[0]?.finish_reason || "Unknown finish reason."
        );
        return res.status(502).json({ error: "The reading provider returned an empty response after retrying. Please try again." });
      }
      res.json({ text });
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
    res.json({ user: publicAccount(user), csrfToken: req.sessionData.csrf_token });
  });

  app.post("/api/auth/signup", authLimiter, requireCsrf, async (req, res) => {
    const { username, email, password, paypalOrderId, signupCode } = req.body || {};
    const hasPaypalOrderId = typeof paypalOrderId === "string" && paypalOrderId.length > 0;
    const hasSignupCode = typeof signupCode === "string" && signupCode.trim().length > 0;
    if (
      typeof username !== "string"
      || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)
    ) {
      return res.status(400).json({
        error: "Choose a username with 3–32 letters, numbers, periods, underscores, or hyphens."
      });
    }
    if (!validEmail(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (!validClientPassword(password)) {
      return res.status(400).json({
        error: "Use a password of 8–12 characters with at least one number and symbol."
      });
    }
    if (
      (paypalOrderId !== undefined && typeof paypalOrderId !== "string")
      || (signupCode !== undefined && typeof signupCode !== "string")
      || (hasPaypalOrderId && paypalOrderId.length > 128)
      || (hasSignupCode && signupCode.length > 64)
      || (hasPaypalOrderId && hasSignupCode)
    ) {
      return res.status(400).json({
        error: "Signup details are invalid. A signup code and PayPal order cannot be used together."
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
    } else if (hasPaypalOrderId) {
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
        } else if (hasPaypalOrderId) {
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
      res.status(201).json({ user: publicAccount(user), csrfToken: req.sessionData.csrf_token });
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

  const recoveryMessage = "If a client account matches that email, a verification code has been sent.";
  app.post("/api/auth/recovery/request", recoveryLimiter, requireCsrf, async (req, res) => {
    const { email, purpose } = req.body || {};
    if (!validEmail(email) || !["username", "password"].includes(purpose)) {
      return res.status(400).json({ error: "Enter a valid email and choose username or password recovery." });
    }
    if (!emailSender.isConfigured()) {
      return res.status(503).json({
        error: "Account recovery email is not configured. Please use the Need Help form."
      });
    }

    const user = db.prepare(`
      SELECT id, username, email
      FROM users
      WHERE email = ? COLLATE NOCASE AND role = 'client'
    `).get(email.trim());
    if (!user) {
      return res.json({ message: recoveryMessage });
    }

    const recentlySent = db.prepare(`
      SELECT 1
      FROM account_recovery_codes
      WHERE account_id = ? AND purpose = ?
        AND created_at > datetime('now', '-1 minute')
    `).get(user.id, purpose);
    if (recentlySent) {
      return res.json({ message: recoveryMessage });
    }

    const code = newVerificationCode();
    const codeHash = hashToken(code);
    const expiresAt = Math.floor(Date.now() / 1000) + RECOVERY_CODE_TTL_SECONDS;
    db.prepare(`
      INSERT INTO account_recovery_codes (account_id, purpose, code_hash, expires_at, attempts)
      VALUES (?, ?, ?, ?, 0)
      ON CONFLICT(account_id, purpose) DO UPDATE SET
        code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        created_at = datetime('now')
    `).run(user.id, purpose, codeHash, expiresAt);

    const action = purpose === "username" ? "confirm your username recovery" : "reset your password";
    try {
      const delivery = await emailSender.send({
        to: user.email,
        subject: "Your 3rdEye verification code",
        text: `Use this code to ${action}: ${code}\n\nThe code expires in 15 minutes. If you did not request this, you can ignore this email.`
      });
      res.json({
        message: recoveryMessage,
        ...(config.nodeEnv !== "production" && delivery.mocked ? { developmentCode: code } : {})
      });
    } catch (error) {
      db.prepare(`
        DELETE FROM account_recovery_codes
        WHERE account_id = ? AND purpose = ? AND code_hash = ?
      `).run(user.id, purpose, codeHash);
      logger.error("Account recovery email could not be sent:", error.message);
      res.json({ message: recoveryMessage });
    }
  });

  app.post("/api/auth/recovery/complete", recoveryLimiter, requireCsrf, async (req, res) => {
    const { email, purpose, code, newPassword } = req.body || {};
    if (
      !validEmail(email)
      || !["username", "password"].includes(purpose)
      || typeof code !== "string"
      || !/^\d{8}$/.test(code)
      || (purpose === "password" && !validClientPassword(newPassword))
    ) {
      return res.status(400).json({
        error: purpose === "password"
          ? "Enter the 8-digit code and a password of 8–12 characters with a number and symbol."
          : "Enter the email address and valid 8-digit code."
      });
    }

    const user = db.prepare(`
      SELECT id, username
      FROM users
      WHERE email = ? COLLATE NOCASE AND role = 'client'
    `).get(email.trim());
    const invalidCode = () => res.status(400).json({
      error: "That code is invalid or expired. Request a new code and try again."
    });
    if (!user) return invalidCode();

    const now = Math.floor(Date.now() / 1000);
    const storedCode = db.prepare(`
      SELECT code_hash, expires_at, attempts
      FROM account_recovery_codes
      WHERE account_id = ? AND purpose = ?
    `).get(user.id, purpose);
    if (
      !storedCode
      || storedCode.expires_at <= now
      || storedCode.attempts >= MAX_RECOVERY_CODE_ATTEMPTS
    ) {
      return invalidCode();
    }
    if (!verifyTokenHash(code, storedCode.code_hash)) {
      db.prepare(`
        UPDATE account_recovery_codes
        SET attempts = attempts + 1
        WHERE account_id = ? AND purpose = ? AND code_hash = ?
      `).run(user.id, purpose, storedCode.code_hash);
      return invalidCode();
    }

    if (purpose === "username") {
      const completed = db.transaction(() => {
        const current = db.prepare(`
          SELECT code_hash, expires_at, attempts
          FROM account_recovery_codes
          WHERE account_id = ? AND purpose = ?
        `).get(user.id, purpose);
        if (
          !current
          || current.expires_at <= now
          || current.attempts >= MAX_RECOVERY_CODE_ATTEMPTS
          || !verifyTokenHash(code, current.code_hash)
        ) return false;
        return db.prepare(`
          DELETE FROM account_recovery_codes
          WHERE account_id = ? AND purpose = ? AND code_hash = ?
        `).run(user.id, purpose, current.code_hash).changes === 1;
      })();
      if (!completed) return invalidCode();
      return res.json({ username: user.username });
    }

    const passwordHash = await hashPassword(newPassword);
    const completed = db.transaction(() => {
      const current = db.prepare(`
        SELECT code_hash, expires_at, attempts
        FROM account_recovery_codes
        WHERE account_id = ? AND purpose = ?
      `).get(user.id, purpose);
      if (
        !current
        || current.expires_at <= now
        || current.attempts >= MAX_RECOVERY_CODE_ATTEMPTS
        || !verifyTokenHash(code, current.code_hash)
      ) return false;

      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, user.id);
      db.prepare("DELETE FROM account_recovery_codes WHERE account_id = ?").run(user.id);
      db.prepare("DELETE FROM sessions WHERE account_id = ?").run(user.id);
      return true;
    })();
    if (!completed) return invalidCode();
    res.json({ message: "Your password was reset. Sign in with your new password." });
  });

  app.post("/api/auth/recovery/help", helpRequestLimiter, requireCsrf, async (req, res) => {
    const {
      name,
      dateOfBirth,
      lastReadingDate = "",
      readingTopic = "",
      responseEmail
    } = req.body || {};
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedTopic = typeof readingTopic === "string" ? readingTopic.trim() : "";
    const normalizedLastReadingDate = typeof lastReadingDate === "string" ? lastReadingDate : "";
    if (
      normalizedName.length < 2
      || normalizedName.length > 100
      || !validPastDate(dateOfBirth)
      || (lastReadingDate !== undefined && typeof lastReadingDate !== "string")
      || (readingTopic !== undefined && typeof readingTopic !== "string")
      || (normalizedLastReadingDate && !validPastDate(normalizedLastReadingDate))
      || normalizedTopic.length > 500
      || (!normalizedLastReadingDate && !normalizedTopic)
      || !validEmail(responseEmail)
    ) {
      return res.status(400).json({
        error: "Enter your name, date of birth, a valid contact email, and either a remembered reading date or topic."
      });
    }

    db.prepare(`
      INSERT INTO account_help_requests
        (name, date_of_birth, last_reading_date, reading_topic, response_email)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      normalizedName,
      dateOfBirth,
      normalizedLastReadingDate || null,
      normalizedTopic || null,
      responseEmail.trim().toLowerCase()
    );

    if (validEmail(config.adminEmail) && emailSender.isConfigured() && config.emailMode === "smtp") {
      try {
        await emailSender.send({
          to: config.adminEmail,
          subject: "A new 3rdEye account-help request needs review",
          text: "A new account-help request was submitted. Sign in to the 3rdEye admin portal to review it."
        });
      } catch (error) {
        logger.error("Account-help notification could not be sent:", error.message);
      }
    }

    res.status(201).json({
      message: "Your request was received. An administrator will review it and contact the email you provided."
    });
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

  app.put("/api/account/profile", requireCsrf, requireAccount, async (req, res) => {
    const body = req.body || {};
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const currentPassword = body.currentPassword;
    if (
      !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)
      || !validEmail(email)
      || typeof currentPassword !== "string"
      || currentPassword.length < 1
      || currentPassword.length > 128
    ) {
      return res.status(400).json({ error: "Choose a valid username and email, and enter your current password." });
    }

    const account = db.prepare(
      "SELECT id, password_hash FROM users WHERE id = ?"
    ).get(req.sessionData.account_id);
    if (!account) {
      return res.status(401).json({ error: "Please sign in to continue." });
    }
    if (!(await verifyPassword(currentPassword, account.password_hash))) {
      return res.status(403).json({ error: "Your current password is incorrect." });
    }

    try {
      db.prepare("UPDATE users SET username = ?, email = ? WHERE id = ?")
        .run(username, email, account.id);
      const updatedAccount = db.prepare(
        "SELECT id, username, email, role FROM users WHERE id = ?"
      ).get(account.id);
      res.json({ user: publicAccount(updatedAccount) });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "That username or email is already in use." });
      }
      throw error;
    }
  });

  app.get("/api/readings/profile", requireClient, (req, res) => {
    res.json({ profile: getReadingProfile(db, req.sessionData.account_id) });
  });

  app.put("/api/readings/profile", requireCsrf, requireClient, (req, res) => {
    const body = req.body || {};
    const optionalText = (value, maxLength) => {
      if (value === undefined || value === null || value === "") return "";
      return typeof value === "string" && value.trim().length <= maxLength
        ? value.trim()
        : null;
    };
    const fullBirthName = optionalText(body.full_birth_name, 200);
    const marriedName = optionalText(body.married_name, 200);
    const requestedBirthTime = optionalText(body.birth_time, 20);
    const birthTime = requestedBirthTime || "Unknown";
    const locationId = typeof body.locationId === "string" ? body.locationId : "";
    const selectedLocation = getCityDirectory().find((location) => location.id === locationId);

    if (
      !validPastDate(body.date_of_birth)
      || fullBirthName === null
      || marriedName === null
      || requestedBirthTime === null
      || body.consent !== true
      || (birthTime !== "Unknown" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(birthTime))
      || !selectedLocation
      || body.location !== selectedLocation.label
    ) {
      return res.status(400).json({ error: "Your birth details, location, and consent are required." });
    }

    saveReadingProfile(db, req.sessionData.account_id, {
      date_of_birth: body.date_of_birth,
      full_birth_name: fullBirthName,
      married_name: marriedName,
      birth_time: birthTime
    }, selectedLocation);
    res.json({ profile: getReadingProfile(db, req.sessionData.account_id) });
  });

  app.post("/api/readings/three-card", requireCsrf, requireClient, (req, res) => {
    const body = req.body || {};
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const subCategory = body.subCategory === undefined || body.subCategory === null
      ? ""
      : typeof body.subCategory === "string" && body.subCategory.trim().length <= 60
        ? body.subCategory.trim()
        : null;
    const aiSummary = body.aiSummary === undefined || body.aiSummary === null
      ? ""
      : typeof body.aiSummary === "string" && body.aiSummary.trim().length <= 2000
        ? body.aiSummary.trim()
        : null;
    const cards = Array.isArray(body.cards) && body.cards.length === 3
      ? body.cards.map((card) => {
          const name = typeof card?.name === "string" ? card.name.trim() : "";
          const image = typeof card?.image === "string" ? card.image.trim() : "";
          if (
            !name || name.length > 100
            || image.length > 2048
            || (image && !/^https:\/\//i.test(image) && !image.startsWith("/"))
          ) {
            return null;
          }
          return { name, image };
        })
      : null;

    if (
      !THREE_CARD_CATEGORIES.has(category)
      || subCategory === null
      || !aiSummary
      || !cards
      || cards.some((card) => card === null)
    ) {
      return res.status(400).json({ error: "The three-card reading details are incomplete or invalid." });
    }

    const payload = {
      username: req.sessionData.username,
      category,
      subCategory,
      cards,
      ai_summary: aiSummary
    };

    const savedReading = db.transaction(() => {
      let quota = getThreeCardReadingQuota(db, req.sessionData.account_id);
      let replacedOldest = false;
      while (!quota.unlimited && quota.saved >= MAX_FREE_THREE_CARD_READINGS) {
        const oldest = db.prepare(`
          SELECT id
          FROM three_card_readings
          WHERE account_id = ?
          ORDER BY created_at ASC, id ASC
          LIMIT 1
        `).get(req.sessionData.account_id);
        if (!oldest) break;
        db.prepare("DELETE FROM three_card_readings WHERE id = ? AND account_id = ?")
          .run(oldest.id, req.sessionData.account_id);
        replacedOldest = true;
        quota = { ...quota, saved: quota.saved - 1 };
      }

      const result = db.prepare(`
        INSERT INTO three_card_readings (account_id, payload)
        VALUES (?, ?)
      `).run(req.sessionData.account_id, JSON.stringify(payload));

      return {
        id: Number(result.lastInsertRowid),
        replacedOldest,
        readingQuota: getThreeCardReadingQuota(db, req.sessionData.account_id)
      };
    })();

    res.status(201).json(savedReading);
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
      ...JSON.parse(reading.payload),
      isReaderReading: true
    }));

    const threeCardReadings = db.prepare(`
      SELECT id, payload, created_at
      FROM three_card_readings
      WHERE account_id = ?
      ORDER BY created_at DESC, id DESC
    `).all(req.sessionData.account_id).map((reading) => ({
      id: `three-card-${reading.id}`,
      createdAt: reading.created_at,
      updatedAt: reading.created_at,
      isThreeCardReading: true,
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

    const allReadings = [...readings, ...threeCardReadings].sort((a, b) => {
      const aTimestamp = Date.parse(a.updatedAt || a.createdAt) || 0;
      const bTimestamp = Date.parse(b.updatedAt || b.createdAt) || 0;
      return bTimestamp - aTimestamp || String(b.id).localeCompare(String(a.id));
    });

    res.json({
      profile: getReadingProfile(db, req.sessionData.account_id),
      readings: allReadings,
      purchases,
      readingQuota: getThreeCardReadingQuota(db, req.sessionData.account_id)
    });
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

    let appBaseUrl;
    try {
      appBaseUrl = getPublicAppUrl(req, config);
    } catch (error) {
      logger.error("PayPal redirect URL configuration failed:", error.message);
      return res.status(503).json({ error: "PayPal redirect checkout is not configured for this site." });
    }
    const returnUrl = new URL("checkout/return", appBaseUrl).href;
    const cancelUrl = new URL(
      `offers?serviceId=${encodeURIComponent(service.id)}&checkout=cancelled`,
      appBaseUrl
    ).href;

    try {
      const order = await paypal.createOrder({
        amount: service.amount,
        currency: service.currency,
        description: service.name,
        serviceId: service.id,
        returnUrl,
        cancelUrl
      });
      if (!order.id) {
        throw new Error("PayPal did not return an order ID.");
      }
      const approvalUrl = getPayPalApprovalUrl(order, config);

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
        currency: service.currency,
        approvalUrl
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
      || !validClientPassword(password)
    ) {
      return res.status(400).json({
        error: "Use a 3–32 character username, a valid email, and a password of 8–12 characters with at least one number and symbol."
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

  app.put("/api/admin/clients/:id/password", requireCsrf, requireAdmin, async (req, res) => {
    const accountId = Number(req.params.id);
    const { password } = req.body || {};
    if (!Number.isSafeInteger(accountId) || accountId < 1) {
      return res.status(400).json({ error: "Choose a valid client account." });
    }
    if (!validClientPassword(password)) {
      return res.status(400).json({
        error: "Use a password of 8–12 characters with at least one number and symbol."
      });
    }

    const passwordHash = await hashPassword(password);
    const resetClientPassword = db.transaction(() => {
      const update = db.prepare(`
        UPDATE users SET password_hash = ?
        WHERE id = ? AND role = 'client'
      `).run(passwordHash, accountId);
      if (update.changes !== 1) return false;

      db.prepare("DELETE FROM sessions WHERE account_id = ?").run(accountId);
      db.prepare("DELETE FROM account_recovery_codes WHERE account_id = ?").run(accountId);
      return true;
    });

    if (!resetClientPassword()) {
      return res.status(404).json({ error: "Client account not found." });
    }
    res.json({
      message: "Client password reset. Their existing sessions have been signed out."
    });
  });

  app.get("/api/admin/account-help-requests", requireAdmin, (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const requests = db.prepare(`
      SELECT id, name, date_of_birth AS dateOfBirth,
             last_reading_date AS lastReadingDate,
             reading_topic AS readingTopic,
             response_email AS responseEmail,
             status, created_at AS createdAt
      FROM account_help_requests
      ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,
               created_at DESC
      LIMIT 100
    `).all();
    res.json({ requests });
  });

  app.patch("/api/admin/account-help-requests/:id/status", requireCsrf, requireAdmin, (req, res) => {
    const requestId = Number(req.params.id);
    const { status } = req.body || {};
    if (!Number.isSafeInteger(requestId) || requestId < 1 || !["open", "reviewing", "resolved"].includes(status)) {
      return res.status(400).json({ error: "Choose a valid request status." });
    }

    const result = db.prepare(`
      UPDATE account_help_requests
      SET status = ?
      WHERE id = ?
    `).run(status, requestId);
    if (result.changes !== 1) {
      return res.status(404).json({ error: "That help request was not found." });
    }
    res.json({ id: requestId, status });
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
  const frontendEntry = path.join(frontendDirectory, "index.html");
  const serveClientPage = (req, res) => {
    if (!fs.existsSync(frontendEntry)) {
      if (config.nodeEnv !== "production") {
        return res.sendFile(path.join(rootDirectory, "admin.html"));
      }
      return res.status(503).send("The 3rdEye web app has not been built. Run npm run build first.");
    }
    res.sendFile(frontendEntry);
  };
  app.get("/readings", serveClientPage);
  app.get("/", serveClientPage);

  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: "API endpoint not found." });
    }
    if (fs.existsSync(frontendEntry) && !path.extname(req.path)) {
      return res.sendFile(frontendEntry);
    }
    if (!fs.existsSync(frontendEntry) && config.nodeEnv !== "production" && !path.extname(req.path)) {
      return res.sendFile(path.join(rootDirectory, "admin.html"));
    }
    res.status(404).send("Not found");
  });

  app.use((error, req, res, next) => {
    logger.error("Unhandled request error:", error);
    if (res.headersSent) {
      return next(error);
    }
    if (error.type === "entity.too.large") {
      const message = req.path === "/api/admin/data-import"
        ? "The import file exceeds the 50 MB limit."
        : "PDF files must be 10 MB or smaller.";
      return res.status(413).json({ error: message });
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

  if (config.demoClientEnabled) {
    createDemoClientSeeder(db, {
      username: "demo",
      email: "demo@example.com",
      passwordHash: await hashPassword("Demo#123")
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
