import dotenv from "dotenv";
import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const adminDirectory = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
dotenv.config({ path: path.join(adminDirectory, ".env") });

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function readLocalData(databasePath) {
  const source = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    const payload = {
      version: 1,
      users: source.prepare(`
        SELECT id, username, email, password_hash, role, created_at
        FROM users
        WHERE role = 'client'
        ORDER BY id
      `).all(),
      payment_orders: source.prepare(`
        SELECT paypal_order_id, capture_id, status, amount, currency, source,
               service_id, fulfillment_status, account_id, created_at, completed_at
        FROM payment_orders
        WHERE account_id IN (SELECT id FROM users WHERE role = 'client')
        ORDER BY paypal_order_id
      `).all(),
      readings: source.prepare(`
        SELECT id, account_id, payment_order_id, title, payload, created_at, updated_at
        FROM readings
        WHERE account_id IN (SELECT id FROM users WHERE role = 'client')
        ORDER BY id
      `).all(),
      three_card_readings: source.prepare(`
        SELECT id, account_id, payload, created_at
        FROM three_card_readings
        WHERE account_id IN (SELECT id FROM users WHERE role = 'client')
        ORDER BY id
      `).all(),
      reading_profiles: source.prepare(`
        SELECT account_id, date_of_birth, full_birth_name, married_name, birth_time,
               location, location_id, location_latitude, location_longitude, consent, updated_at
        FROM reading_profiles
        WHERE account_id IN (SELECT id FROM users WHERE role = 'client')
        ORDER BY account_id
      `).all(),
      reading_attachments: source.prepare(`
        SELECT a.reading_id, a.filename, a.content_type, a.data, a.size_bytes, a.updated_at
        FROM reading_attachments a
        JOIN readings r ON r.id = a.reading_id
        JOIN users u ON u.id = r.account_id
        WHERE u.role = 'client'
        ORDER BY a.reading_id
      `).all().map((attachment) => ({
        ...attachment,
        data: Buffer.from(attachment.data).toString("base64")
      }))
    };
    return payload;
  } finally {
    source.close();
  }
}

function validateDestination(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Use the deployed HTTPS URL, for example https://threerdeye-m6wp.onrender.com");
  }
  if (
    url.protocol !== "https:"
    || url.hostname !== "threerdeye-m6wp.onrender.com"
    || url.username
    || url.password
    || url.search
    || url.hash
  ) {
    throw new Error("For safety, imports are restricted to https://threerdeye-m6wp.onrender.com.");
  }
  return new URL("/api/admin/data-import", url.origin);
}

async function main() {
  const destination = process.argv[2];
  const skipConflictingAccounts = process.argv[3] === "--skip-conflicts";
  if (process.argv.length > 4 || (process.argv[3] && !skipConflictingAccounts)) {
    throw new Error("The only supported option is --skip-conflicts.");
  }
  if (!destination) {
    throw new Error("Usage: npm --prefix admin run import:demo-data -- https://threerdeye-m6wp.onrender.com [--skip-conflicts]");
  }

  const secret = process.env.DATA_IMPORT_SECRET;
  if (!/^[a-f0-9]{64}$/i.test(secret || "")) {
    throw new Error("Set DATA_IMPORT_SECRET to the 64-character secret configured in Render and admin/.env.");
  }

  const databasePath = path.resolve(adminDirectory, "../data/extended-reading.sqlite");
  const payload = readLocalData(databasePath);
  if (payload.users.length === 0) throw new Error("No client accounts were found in the local demo database.");
  payload.skipConflictingAccounts = skipConflictingAccounts;

  const serialized = JSON.stringify(payload);
  const response = await fetch(validateDestination(destination), {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json"
    },
    body: serialized
  });
  const responseText = await response.text();
  let result;
  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(`The live service returned an unexpected response (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    throw new Error(result.error || `The live import failed (HTTP ${response.status}).`);
  }

  console.log(`Import complete. Imported record counts: ${JSON.stringify(result.imported)}.`);
}

main().catch((error) => {
  fail(error.message);
});
