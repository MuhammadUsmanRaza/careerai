"use strict";
/**
 * Application configuration, loaded from environment variables (.env).
 * Secrets (API keys, database password, session secret) are never hard-coded.
 */
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");            // backend/
const PROJECT_ROOT = path.resolve(ROOT, "..");         // repository root
// One .env for the whole project (repository root); backend/.env is also accepted
require("dotenv").config({ path: [path.join(ROOT, ".env"), path.join(PROJECT_ROOT, ".env")], quiet: true });

const env = (name, fallback = "") => {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
};
const bool = (name, fallback = false) => ["1", "true", "yes", "on"].includes(String(env(name, fallback)).trim().toLowerCase());
const int = (name, fallback) => {
  const n = parseInt(env(name, String(fallback)), 10);
  return Number.isFinite(n) ? n : fallback;
};

function buildConfig(name = env("NODE_ENV", "development")) {
  const base = {
    ENV: name,
    DEBUG: name === "development",
    TESTING: false,
    ROOT,
    SECRET_KEY: env("SECRET_KEY") || crypto.randomBytes(32).toString("hex"),

    // Database (MySQL / MariaDB)
    DB: {
      dialect: "mysql",
      host: env("MYSQL_HOST", "localhost"),
      port: int("MYSQL_PORT", 3306),
      username: env("MYSQL_USER", "root"),
      password: env("MYSQL_PASSWORD", ""),
      database: env("MYSQL_DB", "careerai_db"),
    },

    // Sessions & cookies
    SESSION_COOKIE_SECURE: bool("SESSION_COOKIE_SECURE"),
    SESSION_HOURS: 8,
    REMEMBER_DAYS: 7,

    // Brute-force protection
    LOGIN_MAX_ATTEMPTS: int("LOGIN_MAX_ATTEMPTS", 5),
    LOGIN_LOCK_MINUTES: int("LOGIN_LOCK_MINUTES", 15),
    CSRF_ENABLED: true,

    // Uploads
    UPLOAD_FOLDER: path.join(ROOT, "uploads", "resumes"),
    GENERATED_FOLDER: path.join(ROOT, "uploads", "generated"),
    MAX_CONTENT_LENGTH: 5 * 1024 * 1024,
    ALLOWED_RESUME_EXTENSIONS: ["pdf", "docx"],

    // AI provider: "gemini" (Google Gemini) or "openai" (OpenAI)
    AI_PROVIDER: env("AI_PROVIDER", "gemini").trim().toLowerCase(),
    OPENAI_API_KEY: env("OPENAI_API_KEY"),
    OPENAI_MODEL: env("OPENAI_MODEL", "gpt-5.4-mini"),
    OPENAI_TIMEOUT: int("OPENAI_TIMEOUT", 60),
    GEMINI_API_KEY: env("GEMINI_API_KEY"),
    GEMINI_MODEL: env("GEMINI_MODEL", "gemini-3.8-flash"),
    GEMINI_TIMEOUT: int("GEMINI_TIMEOUT", 60),
    AI_REQUESTS_PER_10_MIN: int("AI_REQUESTS_PER_10_MIN", 30),

    // Admin bootstrap
    ADMIN_EMAIL: env("ADMIN_EMAIL"),
    ADMIN_PASSWORD: env("ADMIN_PASSWORD"),
    ADMIN_NAME: env("ADMIN_NAME", "CareerAI Admin"),

    // Built React app (npm run build) served by Express in production
    FRONTEND_DIST: path.join(PROJECT_ROOT, "frontend", "dist"),

    HOST: env("HOST", "127.0.0.1"),
    PORT: int("PORT", 5000),
  };

  if (name === "production") {
    if (!env("SECRET_KEY")) throw new Error("SECRET_KEY must be set in the environment when NODE_ENV=production.");
    base.SESSION_COOKIE_SECURE = true;
  }
  if (name === "test") {
    Object.assign(base, {
      TESTING: true,
      DEBUG: false,
      SECRET_KEY: "test-secret-key",
      DB: { dialect: "sqlite", storage: ":memory:" },
      CSRF_ENABLED: false,
      GEMINI_API_KEY: "test-key",
      AI_PROVIDER: "gemini",
      OPENAI_API_KEY: "",
      AI_REQUESTS_PER_10_MIN: 1000,
      UPLOAD_FOLDER: path.join(require("os").tmpdir(), "careerai-test", "resumes"),
      GENERATED_FOLDER: path.join(require("os").tmpdir(), "careerai-test", "generated"),
    });
  }
  return base;
}

module.exports = { buildConfig, ROOT, PROJECT_ROOT };
