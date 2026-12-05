"use strict";
/**
 * CareerAI application factory (Express).
 *
 * createApp(config) wires: database models, sessions, CSRF protection, Content-Security-Policy,
 * the Nunjucks template engine, all route modules and error pages.
 */
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const express = require("express");
const cookieSession = require("cookie-session");
const nunjucks = require("nunjucks");

const { buildConfig, ROOT } = require("./config");
const { createDb } = require("./models");
const ai = require("./services/ai");
const { HttpError, wantsJson } = require("./lib/http");
const { createRouter } = require("./lib/router");

const ERROR_MESSAGES = {
  400: ["Bad request", "The request could not be understood. Please refresh and try again."],
  403: ["Access denied", "You do not have permission to view this page."],
  404: ["Page not found", "The page you are looking for does not exist or was moved."],
  405: ["Action not allowed", "This page cannot be used that way. Please go back and use the buttons provided."],
  413: ["File too large", "Uploaded files must be smaller than 5 MB."],
  500: ["Something went wrong", "An unexpected error occurred. Please try again later."],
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

  // ---------------------------------------------------------------- templates
  const env = require("./lib/templating").createEnvironment(path.join(ROOT, "views"), config);
  app.locals.nunjucks = env;

  // ---------------------------------------------------------------- security headers + CSP nonce
  app.use((req, res, next) => {
    res.locals.cspNonce = crypto.randomBytes(16).toString("base64url");
    res.setHeader("Content-Security-Policy", [
      "default-src 'self'",
      `script-src 'self' 'nonce-${res.locals.cspNonce}'`,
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

  app.use("/static", express.static(path.join(ROOT, "public"), { maxAge: config.DEBUG ? 0 : "1h", index: false }));

  // ---------------------------------------------------------------- body parsing (5 MB hard limit)
  app.use(express.urlencoded({ extended: false, limit: config.MAX_CONTENT_LENGTH, parameterLimit: 2000 }));
  app.use(express.json({ limit: config.MAX_CONTENT_LENGTH, strict: false }));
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

  // ---------------------------------------------------------------- sessions (signed cookie)
  app.use(cookieSession({
    name: "session",
    keys: [config.SECRET_KEY],
    httpOnly: true,
    sameSite: "lax",
    secure: config.SESSION_COOKIE_SECURE,
  }));
  app.use((req, res, next) => {
    const s = req.session;
    // Sessions expire after 8 hours of inactivity unless "remember me" was ticked (7 days)
    const now = Date.now();
    const maxAge = s.remember ? config.REMEMBER_DAYS * 86400000 : config.SESSION_HOURS * 3600000;
    if (s.seen && now - s.seen > maxAge) req.session = {};
    if (req.session.remember) req.sessionOptions.maxAge = config.REMEMBER_DAYS * 86400000;
    if (req.session.uid) req.session.seen = now - (now % 60000); // refresh at most once a minute
    next();
  });

  // ---------------------------------------------------------------- flash messages + CSRF
  app.use(require("./lib/session").sessionHelpers(config));

  // ---------------------------------------------------------------- current user
  app.use(async (req, res, next) => {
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
    res.locals.current_user = req.user || { is_authenticated: false, is_admin: false, skills: [] };
    if (req.user) req.user.is_authenticated = true;
    next();
  });

  // ---------------------------------------------------------------- routes
  const router = createRouter(app, env);
  app.locals.urlFor = router.urlFor;
  env.addGlobal("url_for", (...args) => router.urlFor(...args));
  const ctx = { app, config, db, models: db.models, logger, router, ai };
  // Async handler errors (Express 5 forwards rejected promises to the error handler)
  require("./routes/dashboard")(ctx);
  require("./routes/auth")(ctx);
  require("./routes/resume")(ctx);
  require("./routes/builder")(ctx);
  require("./routes/interview")(ctx);
  require("./routes/career")(ctx);
  require("./routes/jobs")(ctx);
  require("./routes/admin")(ctx);
  router.finalize();

  // ---------------------------------------------------------------- errors
  const renderError = (req, res, code, title, message) => {
    res.status(code);
    if (wantsJson(req)) return res.json({ ok: false, error: message });
    return res.send(env.render("errors/error.html", { ...res.locals, ...req.templateContext(), code, title, message }));
  };
  app.use((req, res) => {
    const [title, message] = ERROR_MESSAGES[404];
    renderError(req, res, 404, title, message);
  });
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let code = err instanceof HttpError ? err.status : (err.status || err.statusCode || 500);
    if (err.type === "entity.too.large" || err.code === "LIMIT_FILE_SIZE") code = 413;
    if (err.type === "entity.parse.failed") code = 400;
    if (err.code === "EBADCSRFTOKEN") {
      return renderError(req, res, 400, "Security check failed", "Your session form token expired. Please refresh the page and try again.");
    }
    if (!ERROR_MESSAGES[code]) code = code >= 500 ? 500 : 400;
    if (code === 500) logger.error(err && err.stack ? err.stack : String(err));
    const [title, message] = ERROR_MESSAGES[code];
    if (!req.templateContext) req.templateContext = () => ({});
    return renderError(req, res, code, title, message);
  });

  return app;
}

module.exports = { createApp };
