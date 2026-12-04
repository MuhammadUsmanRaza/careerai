"use strict";
/** Nunjucks environment (Jinja2-compatible templates) with CareerAI's filters. */
const nunjucks = require("nunjucks");
const ai = require("../services/ai");

nunjucks.installJinjaCompat();
// Nunjucks wraps functions read from objects (to bind `this`), which hides properties such as
// form.email.label, so form fields are marked and returned as they are.
const baseLookup = nunjucks.runtime.memberLookup;
nunjucks.runtime.memberLookup = function memberLookup(obj, val) {
  if (obj !== null && obj !== undefined) {
    const v = obj[val];
    if (typeof v === "function" && v.__keepIdentity) return v;
    // Jinja-compat maps names such as items/keys/values to dict methods; real data wins
    if (v !== undefined && typeof v !== "function" && typeof obj === "object") return v;
  }
  return baseLookup.call(this, obj, val);
};
const Safe = (s) => new nunjucks.runtime.SafeString(s);

/**
 * Jinja truthiness: empty lists, empty dicts and empty strings are false (in JavaScript `[]` and `{}`
 * are true). The compiler is patched so {% if %}, inline if, `not`, `and` and `or` follow Jinja.
 */
function jinjaTruthy(v) {
  if (!v) return false;
  if (Array.isArray(v) || typeof v === "string") return v.length > 0;
  if (v instanceof nunjucks.runtime.SafeString) return String(v).length > 0;
  if (v instanceof Map || v instanceof Set) return v.size > 0;
  if (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.keys(v).length > 0;
  return true;
}
nunjucks.runtime.jinjaTruthy = jinjaTruthy;
(function patchCompiler() {
  const proto = nunjucks.compiler.Compiler.prototype;
  if (proto.__jinjaTruthy) return;
  proto.__jinjaTruthy = true;
  const wrapCond = (node) => new nunjucks.nodes.FunCall(node.lineno, node.colno,
    new nunjucks.nodes.Symbol(node.lineno, node.colno, "__jinjaTruthy"), new nunjucks.nodes.NodeList(node.lineno, node.colno, [node]));
  const baseIf = proto.compileIf;
  proto.compileIf = function (node, frame, async) {
    if (!node.__wrapped) { node.cond = wrapCond(node.cond); node.__wrapped = true; }
    return baseIf.call(this, node, frame, async);
  };
  const baseInlineIf = proto.compileInlineIf;
  proto.compileInlineIf = function (node, frame) {
    if (!node.__wrapped) { node.cond = wrapCond(node.cond); node.__wrapped = true; }
    return baseInlineIf.call(this, node, frame);
  };
  proto.compileNot = function (node, frame) {
    this._emit("!runtime.jinjaTruthy(");
    this.compile(node.target, frame);
    this._emit(")");
  };
  // `a or b` / `a and b` return one of the operands, like Python
  proto.compileOr = function (node, frame) {
    this._emit("(function(l){return runtime.jinjaTruthy(l)?l:(");
    this.compile(node.right, frame);
    this._emit(");}).call(this,");
    this.compile(node.left, frame);
    this._emit(")");
  };
  proto.compileAnd = function (node, frame) {
    this._emit("(function(l){return runtime.jinjaTruthy(l)?(");
    this.compile(node.right, frame);
    this._emit("):l;}).call(this,");
    this.compile(node.left, frame);
    this._emit(")");
  };
})();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");

/** strftime subset used by the templates (UTC). */
function strftime(d, fmt) {
  return fmt.replace(/%([dbYHMSmy])/g, (_, c) => ({
    d: pad(d.getUTCDate()), b: MONTHS[d.getUTCMonth()], Y: d.getUTCFullYear(), H: pad(d.getUTCHours()),
    M: pad(d.getUTCMinutes()), S: pad(d.getUTCSeconds()), m: pad(d.getUTCMonth() + 1), y: String(d.getUTCFullYear()).slice(2),
  })[c]);
}
const asDate = (v) => (v instanceof Date ? v : v ? new Date(v) : null);

/** Read a dotted attribute ("answer.score") from an object. */
function attr(obj, dotted) {
  return String(dotted).split(".").reduce((o, k) => (o === null || o === undefined ? o : o[k]), obj);
}
const toArray = (v) => {
  if (v === null || v === undefined) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return [...v];
  if (typeof v[Symbol.iterator] === "function") return [...v];
  if (typeof v === "object") return Object.values(v);
  return [];
};
const kw = (args) => {
  const last = args[args.length - 1];
  return last && typeof last === "object" && last.__keywords ? last : {};
};

function scoreClass(score) {
  if (score === null || score === undefined) return "secondary";
  if (score >= 75) return "success";
  if (score >= 50) return "warning";
  return "danger";
}

/** JSON safe to embed in <script type="application/json"> (like Jinja's |tojson). */
function tojson(value) {
  return Safe(JSON.stringify(value ?? null).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026").replace(/'/g, "\\u0027"));
}

function createEnvironment(viewsDir, config) {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(viewsDir, { noCache: config.DEBUG }), {
    autoescape: true, trimBlocks: false, lstripBlocks: false, throwOnUndefined: false,
  });

  // Stored times are UTC. The text is the UTC fallback; main.js rewrites it in the viewer's time zone.
  env.addFilter("datetime", (value, fmt = "%d %b %Y, %H:%M") => {
    const d = asDate(value);
    if (!d || Number.isNaN(d.getTime())) return "—";
    return Safe(`<time datetime="${strftime(d, "%Y-%m-%dT%H:%M:%S")}Z" data-utc>${strftime(d, fmt)} UTC</time>`);
  });
  env.addFilter("date", (value, fmt = "%d %b %Y") => {
    const d = asDate(value);
    return d && !Number.isNaN(d.getTime()) ? strftime(d, fmt) : "—";
  });
  env.addFilter("score_class", scoreClass);
  env.addFilter("filesize", (n) => {
    n = n || 0;
    return n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
  });
  env.addFilter("tojson", tojson);
  env.addFilter("length", (v) => {
    if (v === null || v === undefined) return 0;
    if (typeof v === "string" || Array.isArray(v)) return v.length;
    if (v instanceof Map || v instanceof Set) return v.size;
    if (typeof v === "object") return Object.keys(v).length;
    return 0;
  });
  env.addFilter("list", (v) => toArray(v));
  // map('length') applies a filter; map(attribute='x.y') reads an attribute
  env.addFilter("map", function (seq, ...args) {
    const k = kw(args);
    const items = toArray(seq);
    if (k.attribute) return items.map((x) => attr(x, k.attribute));
    const name = args.find((a) => typeof a === "string");
    const f = env.getFilter(name);
    return items.map((x) => f.call(this, x));
  });
  env.addFilter("sum", (seq, ...args) => {
    const k = kw(args);
    const a = k.attribute || (typeof args[0] === "string" ? args[0] : null);
    return toArray(seq).reduce((s, x) => s + (Number(a ? attr(x, a) : x) || 0), 0);
  });
  env.addFilter("sort", (seq, ...args) => {
    const k = kw(args);
    const a = k.attribute || null;
    const reverse = Boolean(k.reverse || args[0] === true);
    const key = (x) => { const v = a ? attr(x, a) : x; return typeof v === "string" ? v.toLowerCase() : v; };
    const out = [...toArray(seq)].sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
    return reverse ? out.reverse() : out;
  });
  env.addFilter("startswith", (s, prefix) => String(s ?? "").startsWith(String(prefix ?? "")));
  env.addFilter("selectattr", (seq, a) => toArray(seq).filter((x) => attr(x, a)));
  env.addFilter("truncate", (s, length = 255, killwords = false, end = "...") => {
    s = String(s ?? "");
    if (s.length <= length + 5) return s;  // Jinja's default leeway
    if (killwords) return s.slice(0, length - end.length) + end;
    const cut = s.slice(0, length - end.length);
    const i = cut.lastIndexOf(" ");
    return (i > 0 ? cut.slice(0, i) : cut) + end;
  });

  env.addGlobal("ai_provider", () => ai.providerLabel());
  env.addGlobal("__jinjaTruthy", jinjaTruthy);
  return env;
}

module.exports = { createEnvironment, scoreClass, strftime };
