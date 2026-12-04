"use strict";
/** HTTP helpers shared by all route modules. */

class HttpError extends Error {
  constructor(status, message = "") {
    super(message || `HTTP ${status}`);
    this.status = status;
  }
}

/** Throw an HTTP error (rendered as the matching error page or JSON). */
function abort(status) { throw new HttpError(status); }

/** fetch() callers expect JSON errors, not HTML pages. */
function wantsJson(req) {
  if (req.is && req.is("application/json")) return true;
  const accept = req.headers && req.headers.accept;
  if (!accept) return false;
  return req.accepts(["text/html", "application/json"]) === "application/json";
}

/** The Referer path if it points at this site, otherwise `fallback` (avoids open redirects). */
function safeReferrer(req, fallback) {
  const ref = req.get("referer");
  if (ref) {
    try {
      const u = new URL(ref);
      if (u.host === req.get("host") && u.pathname.startsWith("/") && !u.pathname.startsWith("//")) return u.pathname + u.search;
    } catch { /* ignore malformed referrers */ }
  }
  return fallback;
}

/** Only allow redirects to relative paths on this site (prevents open redirects). */
function safeNext(target) {
  if (!target || typeof target !== "string") return null;
  if (!target.startsWith("/") || target.startsWith("//") || target.includes("\\") || /[\x00-\x1f]/.test(target)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  return target;
}

/** Positive integer from a route parameter or query string, otherwise null. */
function toInt(value) {
  return /^\d+$/.test(String(value ?? "")) ? parseInt(value, 10) : null;
}

module.exports = { HttpError, abort, wantsJson, safeReferrer, safeNext, toInt };
