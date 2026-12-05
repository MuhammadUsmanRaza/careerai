"use strict";
/** Resume file handling: validation, safe storage and text extraction (PDF / DOCX). */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PDF_SIGNATURE = Buffer.from("%PDF");
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // DOCX files are ZIP archives
const MIN_TEXT_LENGTH = 100;
const MAX_TEXT_LENGTH = 60000;

/** Raised for invalid uploads or unreadable files (message is user-safe). */
class ResumeError extends Error {}

const getExtension = (name) => (name && name.includes(".") ? name.split(".").pop().toLowerCase() : "");

/** Like Werkzeug's secure_filename: ASCII letters, digits, dot, dash and underscore only. */
function secureFilename(name) {
  let s = String(name || "").normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  s = s.replace(/[\\/]/g, " ").split(/\s+/).filter(Boolean).join("_");
  s = s.replace(/[^A-Za-z0-9_.-]/g, "").replace(/^[._]+|[._]+$/g, "");
  return s;
}

/** Check presence, extension, signature and size. Returns {safeName, ext, size}. */
function validateUpload(file, config) {
  if (!file || !file.originalname) throw new ResumeError("Please choose a resume file to upload.");
  let safeName = secureFilename(file.originalname) || "resume";
  const ext = getExtension(file.originalname);
  if (safeName.length > 200) safeName = safeName.slice(0, 190) + (ext ? `.${ext}` : "");
  if (!config.ALLOWED_RESUME_EXTENSIONS.includes(ext)) throw new ResumeError("Only PDF and DOCX files are allowed.");
  const size = file.buffer ? file.buffer.length : 0;
  if (size === 0) throw new ResumeError("The uploaded file is empty.");
  if (size > config.MAX_CONTENT_LENGTH) throw new ResumeError("The file is too large. Maximum size is 5 MB.");
  const header = file.buffer.subarray(0, 4);
  if (ext === "pdf" && !header.equals(PDF_SIGNATURE)) throw new ResumeError("This file is not a valid PDF document.");
  if (ext === "docx" && !header.equals(ZIP_SIGNATURE)) throw new ResumeError("This file is not a valid DOCX document.");
  return { safeName, ext, size };
}

/** Save under a random name (never the user-supplied name). Returns the stored filename. */
function saveUpload(file, ext, config) {
  const stored = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  fs.mkdirSync(config.UPLOAD_FOLDER, { recursive: true });
  fs.writeFileSync(path.join(config.UPLOAD_FOLDER, stored), file.buffer);
  return stored;
}

const filePath = (stored, config) => path.join(config.UPLOAD_FOLDER, path.basename(stored));

function deleteFile(stored, config, logger = console) {
  if (!stored) return;
  try {
    fs.unlinkSync(filePath(stored, config));
  } catch (e) {
    if (e.code !== "ENOENT") logger.warn(`Could not delete uploaded file ${stored}: ${e.message}`);
  }
}

function clean(text) {
  return String(text).replace(/\x00/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Text of the first 15 pages, one line per text row (Mozilla pdf.js). */
async function extractPdf(buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0,
  }).promise;
  try {
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, 15); n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(content.items.map((it) => (it.str || "") + (it.hasEOL ? "\n" : " ")).join(""));
    }
    return pages.join("\n");
  } finally {
    await doc.destroy();
  }
}

async function extractDocx(buffer) {
  const mammoth = require("mammoth");
  const result = await mammoth.extractRawText({ buffer });
  return result.value || "";
}

/** Extract readable text from a stored resume. Throws ResumeError with a user-safe message. */
async function extractText(stored, ext, config, logger = console) {
  let raw;
  try {
    const buffer = fs.readFileSync(filePath(stored, config));
    raw = ext === "pdf" ? await extractPdf(buffer) : await extractDocx(buffer);
  } catch (e) {
    logger.warn(`Resume extraction failed for ${stored}: ${e.message}`);
    throw new ResumeError("We could not read this file. It may be corrupted or password-protected.");
  }
  const text = clean(raw);
  if (text.length < MIN_TEXT_LENGTH) {
    throw new ResumeError("Very little text could be extracted. Scanned/image-only resumes are not supported; please upload a text-based PDF or DOCX.");
  }
  return text.slice(0, MAX_TEXT_LENGTH);
}

module.exports = { ResumeError, validateUpload, saveUpload, filePath, deleteFile, extractText, secureFilename, getExtension };
