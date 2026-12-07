"use strict";
/**
 * API route registration: integer route parameters, CSRF checks for uploads, 405 for known URLs
 * with the wrong method, plus access-control middleware shared by all route modules.
 */
const { HttpError } = require("./http");

function createRouter(app) {
  const methodsByPath = {};      // "/api/resumes/:resume_id" -> Set(["GET", "DELETE"])

  /** Register a route. `methods` is "GET", "POST" or an array. */
  function route(methods, path, ...handlers) {
    const list = Array.isArray(methods) ? methods : [methods];
    methodsByPath[path] = methodsByPath[path] || new Set();
    const intParams = [...path.matchAll(/:([a-z_]*_id)/g)].map((m) => m[1]);
    const acceptsUpload = handlers.some((h) => h && h.__fileUpload);
    const setup = (req, res, next) => {
      // *_id parameters must be numbers; anything else falls through to the next route (or 404)
      for (const p of intParams) if (!/^\d+$/.test(req.params[p])) return next("route");
      // multipart bodies are only parsed (and CSRF-checked) by upload routes; anywhere else the
      // token must arrive in the X-CSRF-Token header, or the request is refused
      if (req.csrfDeferred && !acceptsUpload) {
        try { req.verifyCsrf(); } catch (e) { return next(e); }
      }
      return next();
    };
    for (const m of list) {
      methodsByPath[path].add(m);
      if (m === "GET") methodsByPath[path].add("HEAD");
      app[m.toLowerCase()](path, setup, ...handlers);
    }
  }

  /** After all routes: a known URL with the wrong method answers 405 instead of 404. */
  function finalize() {
    for (const [path, methods] of Object.entries(methodsByPath)) {
      app.all(path, (req, res, next) => {
        if (methods.has(req.method)) return next();
        res.set("Allow", [...methods].join(", "));
        return next(new HttpError(405));
      });
    }
  }

  return { route, finalize };
}

// ------------------------------------------------------------------ access control
const unauthorized = (res) => res.status(401).json({
  ok: false, retryable: false, error: "Your session has expired. Please log in again.",
});

const loginRequired = (req, res, next) => (req.user ? next() : unauthorized(res));
const adminRequired = (req, res, next) => {
  if (!req.user) return unauthorized(res);
  if (!req.user.is_admin) return next(new HttpError(403));
  return next();
};
/** Students only (admins manage the platform, not a career profile). */
const studentRequired = (req, res, next) => {
  if (!req.user) return unauthorized(res);
  if (req.user.is_admin) return next(new HttpError(403));
  return next();
};

/** Fetch a record and make sure it belongs to the current user (404 otherwise, so existence is not revealed). */
async function getOwnedOr404(Model, id, req, options = {}, ownerAttr = "user_id") {
  const obj = /^\d+$/.test(String(id)) ? await Model.findByPk(parseInt(id, 10), options) : null;
  if (!obj || obj[ownerAttr] !== req.user.id) throw new HttpError(404);
  return obj;
}

/**
 * multipart/form-data parsing for one file field (kept in memory, max MAX_CONTENT_LENGTH),
 * followed by the CSRF check that could not run before the body was parsed.
 */
function fileUpload(field, config) {
  const multer = require("multer");
  const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.MAX_CONTENT_LENGTH, files: 1, fields: 50 } }).single(field);
  const middleware = (req, res, next) => {
    if (!req.is("multipart/form-data")) return next();
    return parser(req, res, (err) => {
      if (err) {
        // too many files, unexpected field names, too many fields... -> 400 (file too large -> 413)
        if (err.name === "MulterError" && err.code !== "LIMIT_FILE_SIZE") err.status = 400;
        return next(err);
      }
      try { req.verifyCsrf(); } catch (e) { return next(e); }
      return next();
    });
  };
  middleware.__fileUpload = true;
  return middleware;
}

module.exports = { createRouter, loginRequired, adminRequired, studentRequired, getOwnedOr404, fileUpload };
