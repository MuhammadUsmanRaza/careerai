"use strict";
/**
 * CareerAI API application factory (Express).
 *
 * createApp(config) wires: database models, cookie sessions, CSRF protection, security headers,
 * the JSON REST API under /api and JSON error responses. In production it also serves the built
 * React app (frontend/dist), so the whole project can be deployed as one Node.js process.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cookieSession = require("cookie-session");

const { buildConfig } = require("./config");
const { createDb } = require("./models");
const ai = require("./services/ai");
const { HttpError } = require("./lib/http");
const { createRouter } = require("./lib/router");

const ERROR_MESSAGES = {
  400: "The request could not be understood. Please refresh and try again.",
  401: "Your session has expired. Please log in again.",
  403: "You do not have permission to do that.",
  404: "The page or record you are looking for does not exist or was moved.",
  405: "This action cannot be used that way.",
  409: "This record was changed in the meantime. Please reload and try again.",
  413: "Uploaded files must be smaller than 5 MB.",
  422: "Please fix the highlighted fields.",
  429: "Too many requests. Please wait a moment and try again.",
  500: "An unexpected error occurred. Please try again later.",
  503: "The AI service is temporarily unavailable. Please try again.",
};

function createApp(configOrName) {
  const config = typeof configOrName === "object" && configOrName ? configOrName : buildConfig(configOrName);
  const logger = {
    warn: (m) => { if (!config.TESTING) console.warn(`[warn] ${m}`); },
    error: (m) => { if (!config.TESTING) console.error(`[error] ${m}`); },
  };
  fs.mkdirSync(config.UPLOAD_FOLDER, { recursive: true });
  fs.mkdirSync(config.GENERATED_FOLDER, { recursive: true });

  const db = createDb(config);
  ai.init(config, logger);

  const app = express();
  app.set("trust proxy", false);
  app.disable("x-powered-by");
  app.locals.config = config;
  app.locals.db = db;
  app.locals.logger = logger;

  // ---------------------------------------------------------------- security headers
  app.use((req, res, next) => {
    res.setHeader("Content-Security-Policy", [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // ---------------------------------------------------------------- body parsing (5 MB hard limit)
  app.use("/api", express.json({ limit: config.MAX_CONTENT_LENGTH, strict: false }));
  app.use("/api", express.urlencoded({ extended: false, limit: config.MAX_CONTENT_LENGTH, parameterLimit: 2000 }));
  // NUL characters have no legitimate use in form/JSON/query input and upset some databases
  const stripNul = (v) => {
    if (typeof v === "string") return v.includes("\u0000") ? v.replace(/\u0000/g, "") : v;
    if (Array.isArray(v)) return v.map(stripNul);
    if (v && typeof v === "object") { for (const k of Object.keys(v)) v[k] = stripNul(v[k]); }
    return v;
  };
  app.set("query parser", (str) => stripNul(require("querystring").parse(str)));
  // Express 5 leaves req.body undefined when no parser matched (e.g. text/plain)
  app.use((req, res, next) => {
    req.body = req.body === undefined || req.body === null ? {} : stripNul(req.body);
    next();
  });

  // ---------------------------------------------------------------- sessions (signed, httpOnly cookie)
  app.use("/api", cookieSession({
    name: "session",
    keys: [config.SECRET_KEY],
    httpOnly: true,
    sameSite: "lax",
    secure: config.SESSION_COOKIE_SECURE,
  }));
  app.use("/api", (req, res, next) => {
    const s = req.session;
    // Sessions expire after 8 hours of inactivity unless "remember me" was ticked (7 days)
    const now = Date.now();
    const maxAge = s.remember ? config.REMEMBER_DAYS * 86400000 : config.SESSION_HOURS * 3600000;
    if (s.seen && now - s.seen > maxAge) req.session = {};
    if (req.session.remember) req.sessionOptions.maxAge = config.REMEMBER_DAYS * 86400000;
    if (req.session.uid) req.session.seen = now - (now % 60000); // refresh at most once a minute
    next();
  });

  // ---------------------------------------------------------------- CSRF + login helpers
  app.use("/api", require("./lib/session").sessionHelpers(config));

  // ---------------------------------------------------------------- current user
  app.use("/api", async (req, res, next) => {
    req.user = null;
    const uid = req.session && req.session.uid;
    if (uid) {
      const [rawId, fingerprint] = String(uid).split(":");
      const user = await db.models.User.findByPk(parseInt(rawId, 10), {
        include: [{ association: "skills", include: ["skill"] }],
      });
      // Password changed since this session was issued, or account deactivated -> signed out
      if (user && fingerprint && crypto.timingSafeEqual(Buffer.from(fingerprint.padEnd(16)), Buffer.from(user.session_fingerprint.padEnd(16)))
          && user.is_active) {
        req.user = user;
        user.skills.sort((a, b) => a.id - b.id);
        user._resume_count = await db.models.Resume.count({ where: { user_id: user.id } });
      } else {
        req.session.uid = null;
      }
    }
    next();
  });

  // ---------------------------------------------------------------- API routes
  const router = createRouter(app);
  const ctx = { app, config, db, models: db.models, logger, router, ai };
  require("./routes/auth")(ctx);
  require("./routes/dashboard")(ctx);
  require("./routes/resume")(ctx);
  require("./routes/builder")(ctx);
  require("./routes/interview")(ctx);
  require("./routes/career")(ctx);
  require("./routes/jobs")(ctx);
  require("./routes/admin")(ctx);
  require("./routes/assistant")(ctx);
  router.finalize();
  app.use("/api", (req, res, next) => next(new HttpError(404)));

  // ---------------------------------------------------------------- React app (production build)
  const indexHtml = path.join(config.FRONTEND_DIST, "index.html");
  if (!config.TESTING && fs.existsSync(indexHtml)) {
    // Vite gives built files content-hashed names, so they can be cached for a year
    app.use("/assets", express.static(path.join(config.FRONTEND_DIST, "assets"), {
      index: false, fallthrough: false, immutable: true, maxAge: config.DEBUG ? 0 : "365d",
    }));
    app.use(express.static(config.FRONTEND_DIST, { maxAge: config.DEBUG ? 0 : "1h", index: false }));
    // Client-side routes (/dashboard, /resume/3 ...) all load the single-page app; the page itself is
    // never cached, so a new build is picked up on the next visit
    app.get(/^\/(?!api\/|assets\/).*/, (req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(indexHtml);
    });
  }

  // ---------------------------------------------------------------- errors (always JSON)
  app.use((req, res) => res.status(404).json({ ok: false, error: ERROR_MESSAGES[404] }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let code = err instanceof HttpError ? err.status : (err.status || err.statusCode || 500);
    if (err.type === "entity.too.large" || err.code === "LIMIT_FILE_SIZE") code = 413;
    if (err.type === "entity.parse.failed") code = 400;
    if (!ERROR_MESSAGES[code]) code = code >= 500 ? 500 : 400;
    if (code === 500) logger.error(err && err.stack ? err.stack : String(err));
    const message = (err instanceof HttpError && err.userMessage) || ERROR_MESSAGES[code];
    const extra = err instanceof HttpError ? err.extra : {};
    return res.status(code).json({ ok: false, error: message, ...extra });
  });

  return app;
}

module.exports = { createApp };
