"use strict";
/** HTTP helpers shared by all API route modules. */

class HttpError extends Error {
  /**
   * @param status  HTTP status code
   * @param message user-readable message (a generic one is used when empty)
   * @param extra   extra JSON fields for the error response (e.g. {errors: {...}})
   */
  constructor(status, message = "", extra = {}) {
    super(message || `HTTP ${status}`);
    this.status = status;
    this.userMessage = message || null;
    this.extra = extra;
  }
}

/** Throw an HTTP error (sent to the client as {ok: false, error}). */
function abort(status, message = "", extra = {}) { throw new HttpError(status, message, extra); }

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

/** A string query/body value, or "" for anything else (arrays, objects, undefined). */
const str = (v) => (typeof v === "string" ? v : "");

module.exports = { HttpError, abort, safeNext, toInt, str };
