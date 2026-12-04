"use strict";
/**
 * Small server-side form library (fields, validation, HTML rendering, CSRF hidden field).
 *
 * Every form is validated on the server; the browser's HTML5 checks are only a convenience.
 * Field objects are callable from Nunjucks templates: {{ form.email(class='form-control') }}.
 */
const nunjucks = require("nunjucks");
const validator = require("validator");

const Safe = (html) => new nunjucks.runtime.SafeString(html);
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

class StopValidation extends Error {}
class ValidationError extends Error {}

// ------------------------------------------------------------------ validators
const DataRequired = (message) => (form, field) => {
  const d = field.data;
  if (d === null || d === undefined || d === false || (typeof d === "string" && !d.trim())) {
    field.errors.length = 0;
    throw new StopValidation(message || "This field is required.");
  }
};
DataRequired.flag = "required";
const Optional = () => {
  const v = (form, field) => {
    const raw = field.raw_data;
    if (raw === undefined || raw === null || String(raw).trim() === "") {
      field.errors.length = 0;
      throw new StopValidation(null);
    }
  };
  v.optional = true;
  return v;
};
const Length = ({ min = -1, max = -1, message } = {}) => {
  const v = (form, field) => {
    const n = field.data ? String(field.data).length : 0;
    if (n < min || (max !== -1 && n > max)) {
      if (message) throw new ValidationError(message);
      if (max === -1) throw new ValidationError(`Field must be at least ${min} character${min === 1 ? "" : "s"} long.`);
      if (min === -1) throw new ValidationError(`Field cannot be longer than ${max} character${max === 1 ? "" : "s"}.`);
      throw new ValidationError(`Field must be between ${min} and ${max} characters long.`);
    }
  };
  // rendered as minlength/maxlength attributes, like WTForms
  v.fieldFlags = { ...(min !== -1 ? { minlength: min } : {}), ...(max !== -1 ? { maxlength: max } : {}) };
  return v;
};
const Email = (message) => (form, field) => {
  const v = String(field.data || "").trim();
  if (!validator.isEmail(v, { allow_utf8_local_part: true, require_tld: true })) {
    throw new ValidationError(message || "Invalid email address.");
  }
};
const EqualTo = (other, message) => (form, field) => {
  if (field.data !== form[other].data) throw new ValidationError(message || `Field must be equal to ${other}.`);
};
const NumberRange = (min, max, message) => {
  const v = (form, field) => {
    const n = field.data;
    if (n === null || n === undefined || n < min || n > max) {
      throw new ValidationError(message || `Number must be between ${min} and ${max}.`);
    }
  };
  v.fieldFlags = { min, max };  // rendered as min/max attributes, like WTForms
  return v;
};
const URL = (message) => (form, field) => {
  const v = String(field.data || "");
  if (!validator.isURL(v, { protocols: ["http", "https"], require_protocol: true, require_tld: true })) {
    throw new ValidationError(message || "Invalid URL.");
  }
};
const StrongPassword = () => (form, field) => {
  const v = field.data || "";
  if (v.length < 8 || !/[A-Za-z]/.test(v) || !/\d/.test(v)) {
    throw new ValidationError("Password must be at least 8 characters and contain letters and numbers.");
  }
};

// ------------------------------------------------------------------ fields
function attrsHtml(attrs) {
  return Object.entries(attrs)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))  // sorted like WTForms' html_params
    .filter(([k, v]) => k !== "__keywords" && v !== null && v !== undefined && v !== false)
    .map(([k, v]) => (v === true ? ` ${esc(k)}` : ` ${esc(k)}="${esc(v)}"`))
    .join("");
}
/** Nunjucks passes keyword arguments as a final object flagged with __keywords. */
function kwargs(args) {
  const last = args[args.length - 1];
  return last && typeof last === "object" && last.__keywords ? last : {};
}

function makeField(type, label, validators = [], opts = {}) {
  return { type, label, validators, ...opts };
}
const StringField = (label, validators, opts) => makeField("StringField", label, validators, opts);
const PasswordField = (label, validators, opts) => makeField("PasswordField", label, validators, opts);
const TextAreaField = (label, validators, opts) => makeField("TextAreaField", label, validators, opts);
const IntegerField = (label, validators, opts) => makeField("IntegerField", label, validators, opts);
const URLField = (label, validators, opts) => makeField("URLField", label, validators, opts);
const BooleanField = (label, validators, opts) => makeField("BooleanField", label, validators, opts);
const SelectField = (label, choices, validators, opts) => makeField("SelectField", label, validators, { choices, ...opts });
const FileField = (label, validators, opts) => makeField("FileField", label, validators, opts);
const SubmitField = (label) => makeField("SubmitField", label, []);

function buildField(form, key, spec, prefix) {
  const name = prefix ? `${prefix}-${key}` : key;
  const field = function render(...args) {
    // keyword arguments plus any attribute dictionaries passed positionally (Jinja's **extra)
    const a = Object.assign({}, ...args.filter((x) => x && typeof x === "object"));
    delete a.__keywords;
    const cls = a.class; delete a.class;
    const required = field.flags.required ? true : undefined;
    const lengths = Object.assign({}, ...field.validators.map((v) => v.fieldFlags || {}));
    const common = { id: name, name, class: cls, required, ...lengths };
    switch (field.type) {
      case "TextAreaField":
        return Safe(`<textarea${attrsHtml({ ...common, ...a })}>\n${esc(field.data ?? "")}</textarea>`);
      case "SelectField":
        return Safe(`<select${attrsHtml({ ...common, ...a })}>${field.choices.map(([v, l]) =>
          `<option${String(field.data ?? "") === String(v) ? " selected" : ""} value="${esc(v)}">${esc(l)}</option>`).join("")}</select>`);
      case "BooleanField":
        return Safe(`<input${attrsHtml({ ...common, type: "checkbox", value: "y", checked: Boolean(field.data), ...a })}>`);
      case "SubmitField":
        return Safe(`<input${attrsHtml({ id: name, name, type: "submit", value: field.label.text, class: cls, ...a })}>`);
      case "FileField":
        return Safe(`<input${attrsHtml({ id: name, name, type: "file", class: cls, ...a })}>`);
      default: {
        const t = { PasswordField: "password", IntegerField: "number", URLField: "url" }[field.type] || "text";
        const value = field.type === "PasswordField" ? "" : (field.data ?? "");
        return Safe(`<input${attrsHtml({ ...common, type: t, value, ...a })}>`);
      }
    }
  };
  const labelText = spec.label;
  const label = function (...args) {
    return Safe(`<label${attrsHtml({ for: name, ...kwargs(args) })}>${esc(labelText)}</label>`);
  };
  label.text = labelText;
  label.__keepIdentity = true;
  field.__keepIdentity = true;
  label.toString = () => `<label for="${esc(name)}">${esc(labelText)}</label>`;
  Object.assign(field, {
    key, id: name, type: spec.type, label, validators: spec.validators || [], choices: spec.choices,
    errors: [], data: spec.default ?? (spec.type === "BooleanField" ? false : null), raw_data: undefined,
    flags: { required: (spec.validators || []).some((v) => v === DataRequired || v.flag === "required" || v.isRequired) },
  });
  // DataRequired() returns a closure; mark required fields for the HTML "required" attribute
  if ((spec.validators || []).some((v) => v.isRequired)) field.flags.required = true;
  Object.defineProperty(field, "name", { value: name });
  return field;
}

/** Mark a validator as "required" so the field renders the HTML required attribute. */
const required = (message) => { const v = DataRequired(message); v.isRequired = true; return v; };

class Form {
  /**
   * @param req     Express request (POST body is read when the method is POST)
   * @param options {prefix, obj, data}
   */
  constructor(req, { prefix = "", obj = null, data = null } = {}) {
    this._req = req;
    this._prefix = prefix;
    this._fields = [];
    const specs = this.constructor.fields();
    for (const [key, spec] of Object.entries(specs)) {
      const f = buildField(this, key, spec, prefix);
      this[key] = f;
      this._fields.push(f);
      if (obj && key in obj && !["SubmitField", "FileField"].includes(f.type)) f.data = obj[key];
      if (data && key in data) f.data = data[key];
    }
    this._submitted = req && req.method === "POST";
    if (this._submitted) this._processBody(req.body || {}, req.file);
  }

  _processBody(body, file) {
    for (const f of this._fields) {
      const raw = body[f.id];
      f.raw_data = raw;
      switch (f.type) {
        case "BooleanField":
          f.data = raw !== undefined && !["", "false", "0", "n", "off"].includes(String(raw).toLowerCase());
          break;
        case "SubmitField":
          f.data = raw !== undefined;
          break;
        case "IntegerField":
          if (raw === undefined || String(raw).trim() === "") f.data = null;
          else if (/^\s*-?\d+\s*$/.test(String(raw))) f.data = parseInt(raw, 10);
          else { f.data = null; f._coerceError = "Not a valid integer value."; }
          break;
        case "FileField":
          f.data = file || null;
          break;
        default:
          f.data = raw === undefined ? (f.type === "SelectField" ? null : "") : String(Array.isArray(raw) ? raw[0] : raw);
      }
    }
  }

  is_submitted() { return this._submitted; }

  validate() {
    let ok = true;
    for (const f of this._fields) {
      f.errors = [];
      if (f._coerceError) f.errors.push(f._coerceError);
      if (f.type === "SelectField" && f.data !== null && !f.validators.some((v) => v.optional)
          && !f.choices.some(([v]) => String(v) === String(f.data))) {
        f.errors.push("Not a valid choice.");
      }
      for (const v of f.validators) {
        try {
          v(this, f);
        } catch (e) {
          if (e instanceof StopValidation) { if (e.message && e.message !== "null") f.errors.push(e.message); break; }
          if (e instanceof ValidationError) { f.errors.push(e.message); continue; }
          throw e;
        }
      }
      if (f.errors.length) ok = false;
    }
    return ok;
  }

  validate_on_submit() { return this.is_submitted() && this.validate(); }

  get errors() {
    const out = {};
    for (const f of this._fields) if (f.errors.length) out[f.key] = f.errors;
    return out;
  }

  populate_obj(obj) {
    for (const f of this._fields) {
      if (["SubmitField", "FileField"].includes(f.type)) continue;
      obj[f.key] = f.data;
    }
  }

  hidden_tag() {
    const token = this._req && this._req.csrfToken ? this._req.csrfToken() : "";
    const id = this._prefix ? `${this._prefix}-csrf_token` : "csrf_token";  // unique ids when a page has several forms
    return Safe(`<input id="${esc(id)}" name="csrf_token" type="hidden" value="${esc(token)}">`);
  }
}

module.exports = {
  Form, required, DataRequired, Optional, Length, Email, EqualTo, NumberRange, URL, StrongPassword,
  StringField, PasswordField, TextAreaField, IntegerField, URLField, BooleanField, SelectField, FileField, SubmitField,
  esc,
};
