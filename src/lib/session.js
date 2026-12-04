"use strict";
/** Session helpers: flash messages, CSRF tokens, login/logout and the base template context. */
const crypto = require("crypto");
const { HttpError, wantsJson } = require("./http");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

function sessionHelpers(config) {
  return function (req, res, next) {
    req.flash = (message, category = "message") => {
      const list = req.session.flashes || [];
      list.push([category, String(message)]);
      req.session.flashes = list;
    };
    req.csrfToken = () => {
      if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString("base64url");
      return req.session.csrf;
    };
    /** Throws a CSRF error unless the request carries this session's token. */
    req.verifyCsrf = () => {
      if (!config.CSRF_ENABLED || SAFE_METHODS.has(req.method)) return;
      const sent = (req.body && req.body.csrf_token) || req.get("x-csrftoken") || req.get("x-csrf-token");
      if (!safeEqual(sent, req.session.csrf)) {
        const err = new HttpError(400, "CSRF token missing or invalid");
        err.code = "EBADCSRFTOKEN";
        throw err;
      }
    };
    req.login = (user, remember = false) => {
      req.session.uid = `${user.id}:${user.session_fingerprint}`;
      req.session.remember = Boolean(remember);
      req.session.seen = Date.now();
      req.sessionOptions.maxAge = remember ? config.REMEMBER_DAYS * 86400000 : undefined;
      req.user = user;
    };
    req.logout = () => {
      const flashes = req.session.flashes;
      req.session = { flashes };
      req.user = null;
    };
    /** Values every template can use (mirrors Flask's context: current_user, request, csrf_token()...). */
    req.templateContext = () => ({
      current_user: res.locals.current_user,
      request: { endpoint: req.endpoint || "", path: req.path, args: req.query, method: req.method },
      csrf_token: () => req.csrfToken(),
      csp_nonce: () => res.locals.cspNonce,
      get_flashed_messages: (...args) => {
        const last = args[args.length - 1];
        const withCategories = Boolean(args[0] === true || (last && last.with_categories));
        const list = req.session.flashes || [];
        req.session.flashes = [];
        return withCategories ? list : list.map(([, m]) => m);
      },
    });

    // Every state-changing request needs the CSRF token (multipart forms are checked after parsing)
    if (!SAFE_METHODS.has(req.method) && req.is("multipart/form-data")) {
      req.csrfDeferred = true;  // checked after the upload is parsed, or refused by the router
    } else if (!SAFE_METHODS.has(req.method)) {
      try {
        req.verifyCsrf();
      } catch (err) {
        if (wantsJson(req)) return res.status(400).json({ ok: false, error: "Your session form token expired. Please refresh the page and try again." });
        return next(err);
      }
    }
    return next();
  };
}

module.exports = { sessionHelpers };
