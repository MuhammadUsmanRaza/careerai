"use strict";
/** Session helpers: CSRF tokens and login/logout. */
const crypto = require("crypto");
const { HttpError } = require("./http");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

function csrfError() {
  const err = new HttpError(400, "Your session security token expired. Please refresh the page and try again.");
  err.code = "EBADCSRFTOKEN";
  return err;
}

function sessionHelpers(config) {
  return function (req, res, next) {
    /** The session's CSRF token; the React app reads it from /api/auth/me and sends it as X-CSRF-Token. */
    req.csrfToken = () => {
      if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString("base64url");
      return req.session.csrf;
    };
    /** Throws a CSRF error unless the request carries this session's token. */
    req.verifyCsrf = () => {
      if (!config.CSRF_ENABLED || SAFE_METHODS.has(req.method)) return;
      const sent = req.get("x-csrf-token") || req.get("x-csrftoken") || (req.body && req.body.csrf_token);
      if (!safeEqual(sent, req.session.csrf)) throw csrfError();
    };
    req.login = (user, remember = false) => {
      req.session.uid = `${user.id}:${user.session_fingerprint}`;
      req.session.remember = Boolean(remember);
      req.session.seen = Date.now();
      req.sessionOptions.maxAge = remember ? config.REMEMBER_DAYS * 86400000 : undefined;
      req.user = user;
    };
    req.logout = () => {
      req.session = {};
      req.user = null;
    };

    // Every state-changing request needs the CSRF token (multipart uploads are checked after parsing)
    if (!SAFE_METHODS.has(req.method) && req.is("multipart/form-data")) {
      req.csrfDeferred = true;  // checked after the upload is parsed, or refused by the router
    } else if (!SAFE_METHODS.has(req.method)) {
      try { req.verifyCsrf(); } catch (err) { return next(err); }
    }
    return next();
  };
}

module.exports = { sessionHelpers };
