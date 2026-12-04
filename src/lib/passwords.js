"use strict";
/**
 * Password hashing with scrypt (memory-hard, built into Node's crypto module).
 *
 * The stored format is "scrypt:N:r:p$salt$hexdigest" — the same format Werkzeug uses, so accounts created
 * by the earlier Python version of CareerAI keep working. PBKDF2 hashes ("pbkdf2:sha256:iterations$salt$hex")
 * are also verified for completeness.
 */
const crypto = require("crypto");

const N = 32768, R = 8, P = 1, KEYLEN = 64;
const SALT_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function randomSalt(length = 16) {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (const b of bytes) out += SALT_CHARS[b % SALT_CHARS.length];
  return out;
}

function scryptHex(password, salt, n, r, p) {
  return crypto.scryptSync(String(password), salt, KEYLEN, { N: n, r, p, maxmem: 256 * n * r }).toString("hex");
}

function hashPassword(password) {
  const salt = randomSalt();
  return `scrypt:${N}:${R}:${P}$${salt}$${scryptHex(password, salt, N, R, P)}`;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function checkPassword(stored, password) {
  if (!stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3) return false;
  const [method, salt, digest] = parts;
  const m = method.split(":");
  try {
    if (m[0] === "scrypt") {
      const n = parseInt(m[1] || N, 10), r = parseInt(m[2] || R, 10), p = parseInt(m[3] || P, 10);
      return safeEqual(scryptHex(password, salt, n, r, p), digest);
    }
    if (m[0] === "pbkdf2") {
      const algo = m[1] || "sha256";
      const iterations = parseInt(m[2] || "600000", 10);
      const keylen = Buffer.from(digest, "hex").length;
      const hex = crypto.pbkdf2Sync(String(password), salt, iterations, keylen, algo).toString("hex");
      return safeEqual(hex, digest);
    }
  } catch {
    return false;
  }
  return false;
}

module.exports = { hashPassword, checkPassword };
