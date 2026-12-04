"use strict";
/**
 * Route registration with named endpoints (like Flask blueprints), url_for() for templates and
 * redirects, access-control middleware and a render helper.
 */
const { HttpError, wantsJson } = require("./http");

function createRouter(app, env) {
  const endpoints = {};          // "resume.view" -> "/resume/:resume_id"
  const methodsByPath = {};      // "/resume/:resume_id" -> Set(["GET"])

  /** Build a URL: url_for("resume.view", {resume_id: 3}); extra values become the query string. */
  function urlFor(name, ...rest) {
    if (name === "static") {
      const p = rest.find((r) => r && typeof r === "object") || {};
      return `/static/${String(p.filename).split("/").map(encodeURIComponent).join("/")}`;
    }
    const pattern = endpoints[name];
    if (!pattern) throw new Error(`Unknown endpoint ${name}`);
    const params = {};
    for (const r of rest) if (r && typeof r === "object") Object.assign(params, r);
    delete params.__keywords;
    const used = new Set();
    let url = pattern.replace(/:([a-z_]+)/g, (_, key) => {
      used.add(key);
      return encodeURIComponent(params[key]);
    });
    const query = Object.entries(params)
      .filter(([k, v]) => !used.has(k) && v !== null && v !== undefined && v !== "" && k !== "_anchor")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%20/g, "+")}`);
    if (query.length) url += `?${query.join("&")}`;
    if (params._anchor) url += `#${params._anchor}`;
    return url;
  }

  /** Register a route. `methods` is "GET", "POST" or an array. */
  function route(methods, path, endpoint, ...handlers) {
    endpoints[endpoint] = path;
    const list = Array.isArray(methods) ? methods : [methods];
    methodsByPath[path] = methodsByPath[path] || new Set();
    const intParams = [...path.matchAll(/:([a-z_]*_id)/g)].map((m) => m[1]);
    const acceptsUpload = handlers.some((h) => h && h.__fileUpload);
    const setup = (req, res, next) => {
      // <int:...> parameters: anything that is not a number is a 404, like Flask
      for (const p of intParams) if (!/^\d+$/.test(req.params[p])) return next("route");
      req.endpoint = endpoint;
      // multipart bodies are only parsed (and CSRF-checked) by upload routes; anywhere else the
      // token must arrive in the X-CSRFToken header, or the request is refused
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

  return { route, urlFor, finalize, endpoints };
}

/** Render a template with the base context plus `context`. */
function render(req, res, name, context = {}, status = 200) {
  const env = req.app.locals.nunjucks;
  const html = env.render(name, { ...req.templateContext(), ...context });
  return res.status(status).type("html").send(html);
}

function redirect(res, url) { return res.redirect(302, url); }

// ------------------------------------------------------------------ access control
function unauthorized(req, res) {
  if (wantsJson(req)) {
    return res.status(401).json({ ok: false, retryable: false, error: "Your session has expired. Please refresh the page and log in again." });
  }
  req.flash("Please log in to access this page.", "warning");
  const urlFor = req.app.locals.urlFor;
  const next = req.method === "GET" ? req.originalUrl : null;
  return res.redirect(302, urlFor("auth.login", next ? { next } : {}));
}

const loginRequired = (req, res, next) => (req.user ? next() : unauthorized(req, res));
const adminRequired = (req, res, next) => {
  if (!req.user) return unauthorized(req, res);
  if (!req.user.is_admin) return next(new HttpError(403));
  return next();
};
/** Students only (admins manage the platform, not a career profile). */
const studentRequired = (req, res, next) => {
  if (!req.user) return unauthorized(req, res);
  if (req.user.is_admin) return next(new HttpError(403));
  return next();
};

/** Fetch a record and make sure it belongs to the current user (404 otherwise, so existence is not revealed). */
async function getOwnedOr404(Model, id, req, options = {}, ownerAttr = "user_id") {
  const obj = /^\d+$/.test(String(id)) ? await Model.findByPk(parseInt(id, 10), options) : null;
  if (!obj || obj[ownerAttr] !== req.user.id) throw new HttpError(404);
  return obj;
}

module.exports = { createRouter, render, redirect, loginRequired, adminRequired, studentRequired, getOwnedOr404 };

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

module.exports.fileUpload = fileUpload;
