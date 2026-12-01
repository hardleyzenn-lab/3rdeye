import { validEmail } from "./security.js";

const PASSWORD_HASH_PATTERN = /^[a-f0-9]{32}:[a-f0-9]{128}$/i;
const MAX_CLIENTS = 1000;
const MAX_ORDERS = 5000;
const MAX_READINGS = 5000;
const MAX_THREE_CARD_READINGS = 10000;
const MAX_ATTACHMENTS = 5000;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export class DataImportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireString(value, field, maxLength, { allowEmpty = false } = {}) {
  if (
    typeof value !== "string"
    || value.length > maxLength
    || (!allowEmpty && value.trim().length === 0)
  ) {
    throw new DataImportError(`Invalid import field: ${field}.`);
  }
  return value;
}

function requirePositiveInteger(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new DataImportError(`Invalid import field: ${field}.`);
  }
  return value;
}

function requireTimestamp(value, field, nullable = false) {
  if (nullable && value === null) return null;
  return requireString(value, field, 50);
}

function requireJsonString(value, field, maxLength) {
  const json = requireString(value, field, maxLength);
  try {
    JSON.parse(json);
  } catch {
    throw new DataImportError(`Invalid import field: ${field}.`);
  }
  return json;
}

function validatePayload(payload) {
  if (
    !isRecord(payload)
    || payload.version !== 1
    || !Array.isArray(payload.users)
    || !Array.isArray(payload.payment_orders)
    || !Array.isArray(payload.readings)
    || !Array.isArray(payload.three_card_readings)
    || !Array.isArray(payload.reading_profiles)
    || !Array.isArray(payload.reading_attachments)
  ) {
    throw new DataImportError("The import file has an unsupported format.");
  }
  if (
    payload.users.length === 0
    || payload.users.length > MAX_CLIENTS
    || payload.payment_orders.length > MAX_ORDERS
    || payload.readings.length > MAX_READINGS
    || payload.three_card_readings.length > MAX_THREE_CARD_READINGS
    || payload.reading_profiles.length > MAX_CLIENTS
    || payload.reading_attachments.length > MAX_ATTACHMENTS
  ) {
    throw new DataImportError("The import contains an unsupported number of records.");
  }

  const userIds = new Set();
  for (const user of payload.users) {
    if (!isRecord(user) || user.role !== "client") {
      throw new DataImportError("Only client accounts can be imported.");
    }
    user.id = requirePositiveInteger(user.id, "users.id");
    if (userIds.has(user.id)) throw new DataImportError("The import contains duplicate account IDs.");
    userIds.add(user.id);
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(requireString(user.username, "users.username", 32))) {
      throw new DataImportError("The import contains an invalid username.");
    }
    if (!validEmail(requireString(user.email, "users.email", 254))) {
      throw new DataImportError("The import contains an invalid email address.");
    }
    if (!PASSWORD_HASH_PATTERN.test(requireString(user.password_hash, "users.password_hash", 161))) {
      throw new DataImportError("The import contains an unsupported password hash.");
    }
    requireTimestamp(user.created_at, "users.created_at");
  }

  const orderIds = new Set();
  for (const order of payload.payment_orders) {
    if (!isRecord(order)) throw new DataImportError("The import contains an invalid payment order.");
    order.paypal_order_id = requireString(order.paypal_order_id, "payment_orders.paypal_order_id", 200);
    if (orderIds.has(order.paypal_order_id)) throw new DataImportError("The import contains duplicate payment orders.");
    orderIds.add(order.paypal_order_id);
    order.account_id = requirePositiveInteger(order.account_id, "payment_orders.account_id");
    if (!userIds.has(order.account_id)) throw new DataImportError("A payment order has no imported account.");
    if (order.capture_id !== null) {
      order.capture_id = requireString(order.capture_id, "payment_orders.capture_id", 200);
    }
    if (!["CREATED", "COMPLETED"].includes(order.status)) {
      throw new DataImportError("The import contains an invalid payment status.");
    }
    if (!/^\d{1,6}\.\d{2}$/.test(requireString(order.amount, "payment_orders.amount", 10))) {
      throw new DataImportError("The import contains an invalid payment amount.");
    }
    if (!/^[A-Z]{3}$/.test(requireString(order.currency, "payment_orders.currency", 3))) {
      throw new DataImportError("The import contains an invalid payment currency.");
    }
    if (!["paypal", "admin_credit"].includes(order.source)) {
      throw new DataImportError("The import contains an invalid payment source.");
    }
    requireString(order.service_id, "payment_orders.service_id", 100);
    if (!["pending", "in_progress", "fulfilled"].includes(order.fulfillment_status)) {
      throw new DataImportError("The import contains an invalid fulfillment status.");
    }
    requireTimestamp(order.created_at, "payment_orders.created_at");
    requireTimestamp(order.completed_at, "payment_orders.completed_at", true);
  }

  const readingIds = new Set();
  for (const reading of payload.readings) {
    if (!isRecord(reading)) throw new DataImportError("The import contains an invalid reading.");
    reading.id = requirePositiveInteger(reading.id, "readings.id");
    if (readingIds.has(reading.id)) throw new DataImportError("The import contains duplicate reading IDs.");
    readingIds.add(reading.id);
    reading.account_id = requirePositiveInteger(reading.account_id, "readings.account_id");
    if (!userIds.has(reading.account_id)) throw new DataImportError("A reading has no imported account.");
    reading.payment_order_id = requireString(reading.payment_order_id, "readings.payment_order_id", 200);
    if (!orderIds.has(reading.payment_order_id)) {
      throw new DataImportError("A reading has no imported payment order.");
    }
    requireString(reading.title, "readings.title", 500);
    requireJsonString(reading.payload, "readings.payload", 20 * 1024 * 1024);
    requireTimestamp(reading.created_at, "readings.created_at");
    requireTimestamp(reading.updated_at, "readings.updated_at");
  }

  for (const reading of payload.three_card_readings) {
    if (!isRecord(reading)) throw new DataImportError("The import contains an invalid saved reading.");
    reading.id = requirePositiveInteger(reading.id, "three_card_readings.id");
    reading.account_id = requirePositiveInteger(reading.account_id, "three_card_readings.account_id");
    if (!userIds.has(reading.account_id)) {
      throw new DataImportError("A saved reading has no imported account.");
    }
    requireJsonString(reading.payload, "three_card_readings.payload", 5 * 1024 * 1024);
    requireTimestamp(reading.created_at, "three_card_readings.created_at");
  }

  const profileAccountIds = new Set();
  for (const profile of payload.reading_profiles) {
    if (!isRecord(profile)) throw new DataImportError("The import contains an invalid reading profile.");
    profile.account_id = requirePositiveInteger(profile.account_id, "reading_profiles.account_id");
    if (!userIds.has(profile.account_id) || profileAccountIds.has(profile.account_id)) {
      throw new DataImportError("The import contains an invalid reading profile account.");
    }
    profileAccountIds.add(profile.account_id);
    for (const field of [
      "date_of_birth", "full_birth_name", "married_name", "birth_time",
      "location", "location_id"
    ]) {
      requireString(profile[field], `reading_profiles.${field}`, 500, { allowEmpty: field === "full_birth_name" || field === "married_name" });
    }
    for (const field of ["location_latitude", "location_longitude"]) {
      if (typeof profile[field] !== "number" || !Number.isFinite(profile[field])) {
        throw new DataImportError(`Invalid import field: reading_profiles.${field}.`);
      }
    }
    if (profile.location_latitude < -90 || profile.location_latitude > 90) {
      throw new DataImportError("The import contains an invalid profile latitude.");
    }
    if (profile.location_longitude < -180 || profile.location_longitude > 180) {
      throw new DataImportError("The import contains an invalid profile longitude.");
    }
    if (![0, 1].includes(profile.consent)) {
      throw new DataImportError("The import contains an invalid profile consent value.");
    }
    requireTimestamp(profile.updated_at, "reading_profiles.updated_at");
  }

  const attachmentReadingIds = new Set();
  for (const attachment of payload.reading_attachments) {
    if (!isRecord(attachment)) throw new DataImportError("The import contains an invalid attachment.");
    attachment.reading_id = requirePositiveInteger(attachment.reading_id, "reading_attachments.reading_id");
    if (!readingIds.has(attachment.reading_id) || attachmentReadingIds.has(attachment.reading_id)) {
      throw new DataImportError("The import contains an invalid attachment reading.");
    }
    attachmentReadingIds.add(attachment.reading_id);
    const filename = requireString(attachment.filename, "reading_attachments.filename", 255);
    if (/[\\/\r\n\0]/.test(filename)) throw new DataImportError("The import contains an invalid attachment filename.");
    if (attachment.content_type !== "application/pdf") {
      throw new DataImportError("The import contains a non-PDF attachment.");
    }
    if (
      typeof attachment.data !== "string"
      || attachment.data.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(attachment.data)
    ) {
      throw new DataImportError("The import contains invalid PDF data.");
    }
    const data = Buffer.from(attachment.data, "base64");
    if (
      data.length === 0
      || data.length > MAX_ATTACHMENT_BYTES
      || data.toString("base64") !== attachment.data
      || data.length !== attachment.size_bytes
      || data.subarray(0, 5).toString("ascii") !== "%PDF-"
    ) {
      throw new DataImportError("The import contains an invalid PDF size.");
    }
    requireTimestamp(attachment.updated_at, "reading_attachments.updated_at");
  }
}

export function mergeClientData(db, payload, { skipConflictingAccounts = false } = {}) {
  validatePayload(payload);

  const merge = db.transaction(() => {
    if (db.prepare("SELECT 1 FROM data_import_guard WHERE import_key = 'demo-data'").get()) {
      throw new DataImportError("This database has already accepted a data import.", 409);
    }

    const imported = {
      accounts: 0,
      matchedAccounts: 0,
      skippedAccounts: 0,
      paymentOrders: 0,
      readings: 0,
      threeCardReadings: 0,
      profiles: 0,
      attachments: 0
    };
    const accountIds = new Map();
    const skippedAccountIds = new Set();
    const selectUsername = db.prepare("SELECT id, email, role FROM users WHERE username = ? COLLATE NOCASE");
    const selectEmail = db.prepare("SELECT id, username, role FROM users WHERE email = ? COLLATE NOCASE");
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, created_at)
      VALUES (?, ?, ?, 'client', ?)
    `);

    for (const user of payload.users) {
      const byUsername = selectUsername.get(user.username);
      const byEmail = selectEmail.get(user.email);
      if (byUsername || byEmail) {
        if (
          !byUsername
          || !byEmail
          || byUsername.id !== byEmail.id
          || byUsername.role !== "client"
          || byEmail.role !== "client"
        ) {
          if (!skipConflictingAccounts) {
            throw new DataImportError("An account username or email conflicts with an existing live account.", 409);
          }
          skippedAccountIds.add(user.id);
          imported.skippedAccounts += 1;
          continue;
        }
        accountIds.set(user.id, byUsername.id);
        imported.matchedAccounts += 1;
      } else {
        const result = insertUser.run(user.username, user.email, user.password_hash, user.created_at);
        accountIds.set(user.id, Number(result.lastInsertRowid));
        imported.accounts += 1;
      }
    }

    if (imported.accounts + imported.matchedAccounts === 0) {
      throw new DataImportError("All imported accounts conflict with existing live accounts.", 409);
    }

    const orderIds = new Map();
    const selectOrder = db.prepare(
      "SELECT paypal_order_id, account_id, amount, currency FROM payment_orders WHERE paypal_order_id = ?"
    );
    const selectCapture = db.prepare(
      "SELECT paypal_order_id, account_id, amount, currency FROM payment_orders WHERE capture_id = ?"
    );
    const insertOrder = db.prepare(`
      INSERT INTO payment_orders
        (paypal_order_id, capture_id, status, amount, currency, source, service_id,
         fulfillment_status, account_id, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const order of payload.payment_orders) {
      if (skippedAccountIds.has(order.account_id)) continue;
      const accountId = accountIds.get(order.account_id);
      const byOrderId = selectOrder.get(order.paypal_order_id);
      if (byOrderId) {
        if (
          byOrderId.account_id !== accountId
          || byOrderId.amount !== order.amount
          || byOrderId.currency !== order.currency
        ) {
          throw new DataImportError("A payment order conflicts with an existing live record.", 409);
        }
        orderIds.set(order.paypal_order_id, byOrderId.paypal_order_id);
        continue;
      }
      if (order.capture_id) {
        const byCaptureId = selectCapture.get(order.capture_id);
        if (byCaptureId) {
          if (
            byCaptureId.account_id !== accountId
            || byCaptureId.amount !== order.amount
            || byCaptureId.currency !== order.currency
          ) {
            throw new DataImportError("A payment capture conflicts with an existing live record.", 409);
          }
          orderIds.set(order.paypal_order_id, byCaptureId.paypal_order_id);
          continue;
        }
      }
      insertOrder.run(
        order.paypal_order_id,
        order.capture_id,
        order.status,
        order.amount,
        order.currency,
        order.source,
        order.service_id,
        order.fulfillment_status,
        accountId,
        order.created_at,
        order.completed_at
      );
      orderIds.set(order.paypal_order_id, order.paypal_order_id);
      imported.paymentOrders += 1;
    }

    const readingIds = new Map();
    const selectReading = db.prepare(
      "SELECT id, account_id FROM readings WHERE payment_order_id = ?"
    );
    const insertReading = db.prepare(`
      INSERT INTO readings (account_id, payment_order_id, title, payload, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const reading of payload.readings) {
      if (skippedAccountIds.has(reading.account_id)) continue;
      const accountId = accountIds.get(reading.account_id);
      const paymentOrderId = orderIds.get(reading.payment_order_id);
      const existing = selectReading.get(paymentOrderId);
      if (existing) {
        if (existing.account_id !== accountId) {
          throw new DataImportError("A reading conflicts with an existing live record.", 409);
        }
        readingIds.set(reading.id, existing.id);
        continue;
      }
      const result = insertReading.run(
        accountId,
        paymentOrderId,
        reading.title,
        reading.payload,
        reading.created_at,
        reading.updated_at
      );
      readingIds.set(reading.id, Number(result.lastInsertRowid));
      imported.readings += 1;
    }

    const insertThreeCardReading = db.prepare(`
      INSERT INTO three_card_readings (account_id, payload, created_at)
      VALUES (?, ?, ?)
    `);
    for (const reading of payload.three_card_readings) {
      if (skippedAccountIds.has(reading.account_id)) continue;
      insertThreeCardReading.run(
        accountIds.get(reading.account_id),
        reading.payload,
        reading.created_at
      );
      imported.threeCardReadings += 1;
    }

    const selectProfile = db.prepare("SELECT 1 FROM reading_profiles WHERE account_id = ?");
    const insertProfile = db.prepare(`
      INSERT INTO reading_profiles
        (account_id, date_of_birth, full_birth_name, married_name, birth_time, location,
         location_id, location_latitude, location_longitude, consent, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const profile of payload.reading_profiles) {
      if (skippedAccountIds.has(profile.account_id)) continue;
      const accountId = accountIds.get(profile.account_id);
      if (selectProfile.get(accountId)) continue;
      insertProfile.run(
        accountId,
        profile.date_of_birth,
        profile.full_birth_name,
        profile.married_name,
        profile.birth_time,
        profile.location,
        profile.location_id,
        profile.location_latitude,
        profile.location_longitude,
        profile.consent,
        profile.updated_at
      );
      imported.profiles += 1;
    }

    const selectAttachment = db.prepare("SELECT 1 FROM reading_attachments WHERE reading_id = ?");
    const insertAttachment = db.prepare(`
      INSERT INTO reading_attachments
        (reading_id, filename, content_type, data, size_bytes, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const attachment of payload.reading_attachments) {
      const readingId = readingIds.get(attachment.reading_id);
      if (readingId === undefined) continue;
      if (selectAttachment.get(readingId)) continue;
      insertAttachment.run(
        readingId,
        attachment.filename,
        attachment.content_type,
        Buffer.from(attachment.data, "base64"),
        attachment.size_bytes,
        attachment.updated_at
      );
      imported.attachments += 1;
    }

    db.prepare("INSERT INTO data_import_guard (import_key) VALUES ('demo-data')").run();
    return imported;
  });

  return merge();
}
