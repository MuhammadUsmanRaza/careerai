"use strict";
/**
 * PDF generation for the Resume Builder (PDFKit).
 *
 * Text is laid out as flowing paragraphs: long text wraps, very long words are broken and resumes
 * continue onto further pages automatically. Each template defines fonts, colours and heading/header
 * styles; the ATS template avoids tables, colours and graphics.
 *
 * The standard PDF fonts support Latin text (Windows-1252). Other characters (emoji, non-Latin scripts)
 * are replaced with "?" and reported back to the user.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const PDFDocument = require("pdfkit");
const { bulletLines, dateRange, formatMonth } = require("./builder");

const MM = 72 / 25.4;
const FONTS = {
  Helvetica: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique"],
  "Times-Roman": ["Times-Roman", "Times-Bold", "Times-Italic"],
};
//               accent      text       muted      header   heading_rule  name_size  align
const STYLE_CONFIG = {
  modern: ["#4f46e5", "#111827", "#4b5563", "plain", "accent", 22, "left"],
  professional: ["#1f2a44", "#111111", "#444444", "plain", "full", 22, "center"],
  minimal: ["#374151", "#1f2937", "#6b7280", "plain", null, 20, "left"],
  creative: ["#7c3aed", "#1f1f2e", "#55556a", "band", "short", 24, "left"],
  ats: ["#000000", "#000000", "#000000", "plain", null, 16, "left"],
};
const SKILL_GROUPS = [["technical", "Technical skills"], ["soft", "Soft skills"], ["language", "Languages"]];

// Characters the Windows-1252 standard fonts can show
const CP1252_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function encodable(ch) {
  const c = ch.codePointAt(0);
  return c === 0x0a || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.includes(ch);
}

class TextFilter {
  constructor() { this.unsupported = new Set(); }
  t(value) {
    let out = "";
    for (const ch of String(value ?? "")) {
      if (encodable(ch)) out += ch;
      else { this.unsupported.add(ch); out += "?"; }
    }
    return out;
  }
}

function render(data, template, filePath) {
  const [accent, textColor, muted, headerType, rule, nameSize, align] = STYLE_CONFIG[template.slug] || STYLE_CONFIG.modern;
  const [regular, bold, italic] = FONTS[template.font_family] || FONTS.Helvetica;
  const isAts = template.slug === "ats";
  const tf = new TextFilter();
  const t = (v) => tf.t(v);
  const p = data.personal;

  const doc = new PDFDocument({
    size: "A4", bufferPages: true,
    margins: { left: 18 * MM, right: 18 * MM, top: 16 * MM, bottom: 16 * MM },
    info: { Title: `${t(p.full_name)} — Resume`, Author: t(p.full_name), Creator: "CareerAI Resume Builder" },
  });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const ensure = (space) => { if (doc.y + space > bottom()) doc.addPage(); };
  const para = (str, { font = regular, size = 10, color = textColor, alignTo = "left", gap = 1.5, x = left, w = width } = {}) => {
    doc.font(font).fontSize(size).fillColor(color).text(str, x, doc.y, { width: w, align: alignTo, lineGap: gap });
  };
  /** A line with a bold part followed by a regular part. */
  const richLine = (boldText, rest, { size = 10, color = textColor } = {}) => {
    doc.font(bold).fontSize(size).fillColor(color).text(boldText, left, doc.y, { width, continued: Boolean(rest), lineGap: 1.5 });
    if (rest) doc.font(regular).text(rest, { width, lineGap: 1.5 });
  };
  const space = (pts) => { doc.y += pts; };

  const heading = (label) => {
    ensure(40);
    space(8);
    para(t(label.toUpperCase()), { font: bold, size: template.slug === "minimal" ? 10 : 11.5, color: template.slug === "minimal" ? muted : accent });
    space(1);
    if (rule === "accent") { doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1.2).strokeColor(accent).stroke(); space(5); }
    else if (rule === "full") { doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.8).strokeColor("#000000").stroke(); space(5); }
    else if (rule === "short") { doc.moveTo(left, doc.y).lineTo(left + width * 0.12, doc.y).lineWidth(2.5).strokeColor(accent).stroke(); space(6); }
    else space(3);
  };

  /** Entry title with dates right-aligned (or on their own line for ATS). */
  const titleRow = (boldPart, rest, dates) => {
    ensure(48);
    if (isAts || !dates) {
      richLine(boldPart, rest, { size: 10.5 });
      if (dates) para(t(dates), { size: 9, color: muted });
      return;
    }
    const y = doc.y;
    doc.font(bold).fontSize(10.5).fillColor(textColor).text(boldPart, left, y, { width: width * 0.72, continued: Boolean(rest) });
    if (rest) doc.font(regular).text(rest, { width: width * 0.72 });
    const afterTitle = doc.y;
    doc.font(regular).fontSize(9).fillColor(muted).text(t(dates), left + width * 0.72, y + 1, { width: width * 0.28, align: "right" });
    doc.y = Math.max(afterTitle, doc.y);
  };

  const bullets = (lines) => {
    const symbol = isAts ? "-" : "•";
    for (const line of lines) {
      ensure(14);
      const y = doc.y;
      doc.font(regular).fontSize(10).fillColor(textColor).text(symbol, left + 2, y, { width: 10, lineBreak: false });
      doc.text(t(line), left + 12, y, { width: width - 12, lineGap: 1.5 });
      space(1);
    }
  };

  // ---------------------------------------------------------------- header
  const contact = [p.email, p.phone, p.address, p.linkedin_url, p.portfolio_url].filter(Boolean).map(t).join("  |  ");
  if (headerType === "band") {
    const startY = doc.y;
    const pad = 14;
    // measure the band height first
    doc.font(bold).fontSize(nameSize);
    let h = doc.heightOfString(t(p.full_name), { width: width - 2 * pad });
    doc.font(regular).fontSize(9.5);
    if (data.target_role) h += doc.heightOfString(t(data.target_role), { width: width - 2 * pad });
    if (contact) h += 3 + doc.heightOfString(contact, { width: width - 2 * pad });
    doc.rect(left, startY, width, h + 2 * 12).fill(accent);
    doc.y = startY + 12;
    para(t(p.full_name), { font: bold, size: nameSize, color: "#ffffff", x: left + pad, w: width - 2 * pad, gap: 0 });
    if (data.target_role) para(t(data.target_role), { size: 9.5, color: "#ede9fe", x: left + pad, w: width - 2 * pad });
    if (contact) { space(3); para(contact, { size: 9.5, color: "#ede9fe", x: left + pad, w: width - 2 * pad }); }
    doc.y = startY + h + 24 + 6;
  } else {
    para(t(p.full_name), { font: bold, size: nameSize, color: ["minimal", "ats"].includes(template.slug) ? textColor : accent, alignTo: align, gap: 0 });
    if (data.target_role) para(t(data.target_role), { size: 11.5, color: muted, alignTo: align });
    if (contact) { space(2); para(contact, { size: 9, color: muted, alignTo: align }); }
    space(4);
  }

  // ---------------------------------------------------------------- sections
  if (p.summary) {
    heading("Professional Summary");
    for (const line of p.summary.split("\n")) if (line.trim()) para(t(line));
  }

  if (data.experience.length) {
    heading("Experience");
    for (const e of data.experience) {
      titleRow(t(e.job_title), e.company ? ` — ${t(e.company)}` : "", dateRange(e));
      if (e.location) para(t(e.location), { font: isAts ? regular : italic, size: 9.5, color: muted });
      bullets(bulletLines(e.responsibilities));
      const achievements = bulletLines(e.achievements);
      if (achievements.length) {
        ensure(28);
        para("Key achievements", { font: bold });
        bullets(achievements);
      }
      space(5);
    }
  }

  if (data.education.length) {
    heading("Education");
    for (const e of data.education) {
      titleRow(t(e.degree) + (e.field ? ` in ${t(e.field)}` : ""), "", dateRange(e));
      para(t(e.institution) + (e.grade ? `  ·  Grade: ${t(e.grade)}` : ""), { font: isAts ? regular : italic, size: 9.5, color: muted });
      space(5);
    }
  }

  if (data.projects.length) {
    heading("Projects");
    for (const pr of data.projects) {
      ensure(40);
      para(t(pr.title), { font: bold, size: 10.5 });
      if (pr.technologies) para(`Technologies: ${t(pr.technologies)}`, { font: isAts ? regular : italic, size: 9.5, color: muted });
      for (const line of String(pr.description || "").split("\n")) if (line.trim()) para(t(line));
      if (pr.url) para(t(pr.url), { font: isAts ? regular : italic, size: 9.5, color: muted });
      space(5);
    }
  }

  if (data.skills.length) {
    heading("Skills");
    for (const [category, label] of SKILL_GROUPS) {
      const items = data.skills.filter((s) => s.category === category);
      if (!items.length) continue;
      ensure(16);
      richLine(`${label}: `, items.map((s) => t(s.name) + (s.level ? ` (${t(s.level)})` : "")).join(", "));
      space(2);
    }
  }

  if (data.certifications.length) {
    heading("Certifications");
    for (const c of data.certifications) {
      ensure(16);
      let rest = "";
      if (c.issuer) rest += ` — ${t(c.issuer)}`;
      if (c.issue_date) rest += ` (${t(formatMonth(c.issue_date))})`;
      richLine(t(c.name), rest);
      if (c.url) para(`Credential: ${t(c.url)}`, { font: isAts ? regular : italic, size: 9.5, color: muted });
      space(3);
    }
  }

  // Page numbers on continuation pages (page 2 onwards)
  const range = doc.bufferedPageRange();
  for (let i = 1; i < range.count; i++) {
    doc.switchToPage(i);
    const oldBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor("#6b7280")
      .text(`Page ${i + 1}`, left, doc.page.height - 10 * MM - 8, { width, align: "right", lineBreak: false });
    doc.page.margins.bottom = oldBottom;
  }

  doc.end();
  return new Promise((resolve, reject) => {
    stream.on("finish", () => resolve(tf.unsupported));
    stream.on("error", reject);
  });
}

/** Render a resume to a new private file. Returns {stored, unsupported}. */
async function generateFor(resume, data, config) {
  fs.mkdirSync(config.GENERATED_FOLDER, { recursive: true });
  const stored = `${crypto.randomBytes(16).toString("hex")}.pdf`;
  const unsupported = await render(data, resume.template, path.join(config.GENERATED_FOLDER, stored));
  return { stored, unsupported };
}

const generatedPath = (stored, config) => path.join(config.GENERATED_FOLDER, path.basename(stored));

function deleteGenerated(stored, config, logger = console) {
  if (!stored) return;
  try {
    fs.unlinkSync(generatedPath(stored, config));
  } catch (e) {
    if (e.code !== "ENOENT") logger.warn(`Could not delete generated PDF ${stored}: ${e.message}`);
  }
}

module.exports = { render, generateFor, generatedPath, deleteGenerated, STYLE_CONFIG };
