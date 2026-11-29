import {
  createHash,
  randomBytes,
  randomInt,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function newVerificationCode() {
  return randomInt(0, 100_000_000).toString().padStart(8, "0");
}

export function verifyTokenHash(token, expectedHash) {
  if (
    typeof token !== "string"
    || typeof expectedHash !== "string"
    || !/^[a-f0-9]{64}$/i.test(expectedHash)
  ) {
    return false;
  }
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return timingSafeEqual(actual, expected);
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(hash).toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    return false;
  }

  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function newOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function newSignupCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = randomBytes(12);
  const value = Array.from(random, (byte) => alphabet[byte & 31]).join("");
  return `ER-${value.slice(0, 4)}-${value.slice(4, 8)}-${value.slice(8)}`;
}

export function normalizeSignupCode(code) {
  if (typeof code !== "string") return null;
  const normalized = code.toUpperCase().replace(/[\s-]/g, "");
  return /^ER[A-HJ-NP-Z2-9]{12}$/.test(normalized) ? normalized : null;
}

export function validEmail(email) {
  return typeof email === "string"
    && email.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validClientPassword(password) {
  return typeof password === "string"
    && password.length >= 8
    && password.length <= 12
    && /\d/.test(password)
    && /[^A-Za-z0-9\s]/.test(password);
}
