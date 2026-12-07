"use strict";
/**
 * Small server-side form validation library (fields, coercion, validators).
 *
 * The React app sends JSON; every form is validated here on the server, and errors are returned to
 * the client as {field: [messages]} so it can show them next to the inputs.
 */
const validator = require("validator");
const { HttpError } = require("./http");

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
const Length = ({ min = -1, max = -1, message } = {}) => (form, field) => {
  const n = field.data ? String(field.data).length : 0;
  if (n < min || (max !== -1 && n > max)) {
    if (message) throw new ValidationError(message);
    if (max === -1) throw new ValidationError(`Field must be at least ${min} character${min === 1 ? "" : "s"} long.`);
    if (min === -1) throw new ValidationError(`Field cannot be longer than ${max} character${max === 1 ? "" : "s"}.`);
    throw new ValidationError(`Field must be between ${min} and ${max} characters long.`);
  }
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
const NumberRange = (min, max, message) => (form, field) => {
  const n = field.data;
  if (n === null || n === undefined || n < min || n > max) {
    throw new ValidationError(message || `Number must be between ${min} and ${max}.`);
  }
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
/** DataRequired with an optional custom message. */
const required = (message) => DataRequired(message);

// ------------------------------------------------------------------ fields
const field = (type) => (label, validators = [], opts = {}) => ({ type, label, validators, ...opts });
const StringField = field("StringField");
const PasswordField = field("PasswordField");
const TextAreaField = field("TextAreaField");
const IntegerField = field("IntegerField");
const URLField = field("URLField");
const BooleanField = field("BooleanField");
const SelectField = (label, choices, validators, opts) => ({ type: "SelectField", label, validators: validators || [], choices, ...opts });

const FALSE_VALUES = ["", "false", "0", "n", "off", "null"];

class Form {
  /**
   * @param req     Express request (the body is read for any method other than GET/HEAD)
   * @param options {obj, data}: initial values from a model instance / plain object
   */
  constructor(req, { obj = null, data = null } = {}) {
    this._fields = [];
    for (const [key, spec] of Object.entries(this.constructor.fields())) {
      const f = {
        key, type: spec.type, label: spec.label, validators: spec.validators || [], choices: spec.choices,
        errors: [], data: spec.default ?? (spec.type === "BooleanField" ? false : null), raw_data: undefined,
      };
      if (obj && key in obj) f.data = obj[key];
      if (data && key in data) f.data = data[key];
      this[key] = f;
      this._fields.push(f);
    }
    this._submitted = Boolean(req) && !["GET", "HEAD"].includes(req.method);
    if (this._submitted) this._processBody(req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {});
  }

  _processBody(body) {
    for (const f of this._fields) {
      let raw = body[f.key];
      if (raw === null) raw = undefined;
      if (Array.isArray(raw)) raw = raw[0];
      f.raw_data = raw;
      switch (f.type) {
        case "BooleanField":
          f.data = raw !== undefined && !FALSE_VALUES.includes(String(raw).toLowerCase());
          break;
        case "IntegerField":
          if (raw === undefined || String(raw).trim() === "") f.data = null;
          else if (/^\s*-?\d+\s*$/.test(String(raw))) f.data = parseInt(raw, 10);
          else { f.data = null; f._coerceError = "Not a valid integer value."; }
          break;
        default:
          f.data = raw === undefined ? (f.type === "SelectField" ? null : "") : (typeof raw === "object" ? "" : String(raw));
      }
    }
  }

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

  validate_on_submit() { return this._submitted && this.validate(); }

  /** Validate, or throw 422 {error, errors: {field: [messages]}} for the client to display. */
  check(message = "Please fix the highlighted fields.") {
    if (!this.validate()) throw this.failure(message);
    return this;
  }

  /** A 422 error carrying the current field errors (after addError()). */
  failure(message = "Please fix the highlighted fields.") {
    return new HttpError(422, message, { errors: this.errors });
  }

  /** {field: [messages]} for every field with errors. */
  get errors() {
    const out = {};
    for (const f of this._fields) if (f.errors.length) out[f.key] = f.errors;
    return out;
  }

  /** Add an error to one field (e.g. "email already registered") after validation. */
  addError(key, message) { this[key].errors.push(message); }

  populate_obj(obj) {
    for (const f of this._fields) obj[f.key] = f.data;
  }

  /** Current values (for pre-filling the React form). */
  values() {
    return Object.fromEntries(this._fields.filter((f) => f.type !== "PasswordField").map((f) => [f.key, f.data ?? (f.type === "BooleanField" ? false : "")]));
  }

  /** Select options for the client: {field: [[value, label], ...]}. */
  choices() {
    return Object.fromEntries(this._fields.filter((f) => f.type === "SelectField").map((f) => [f.key, f.choices]));
  }
}

module.exports = {
  Form, required, DataRequired, Optional, Length, Email, EqualTo, NumberRange, URL, StrongPassword,
  StringField, PasswordField, TextAreaField, IntegerField, URLField, BooleanField, SelectField,
};
