"use strict";
/**
 * Resume Builder: input validation, (de)serialisation and helpers.
 *
 * The editor sends the whole resume as one JSON document. cleanPayload validates every field
 * server-side (types, lengths, URLs, dates, enumerations) and returns either cleaned data or a list
 * of user-readable errors. Nothing is saved unless the whole document is valid.
 */
const validator = require("validator");

const MAX_ENTRIES = 25;
const SKILL_CATEGORIES = ["technical", "soft", "language"];
const SKILL_LEVELS = ["", "Beginner", "Intermediate", "Advanced", "Expert", "Native", "Fluent", "Conversational"];
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const PERSONAL_FIELDS = {
  full_name: [120, true], email: [255, false], phone: [40, false], address: [200, false],
  linkedin_url: [255, false], portfolio_url: [255, false], summary: [2000, false],
};

// section key in the JSON -> [section_type in DB, {field: [kind, limit]}, required fields]
const SECTIONS = {
  education: ["education", {
    degree: ["text", 150], institution: ["text", 160], field: ["text", 120],
    start: ["month", 7], end: ["month", 7], current: ["bool", 0], grade: ["text", 40],
  }, ["degree", "institution"]],
  experience: ["experience", {
    job_title: ["text", 120], company: ["text", 150], location: ["text", 120],
    start: ["month", 7], end: ["month", 7], current: ["bool", 0],
    responsibilities: ["longtext", 3000], achievements: ["longtext", 2000],
  }, ["job_title", "company"]],
  skills: ["skill", { name: ["text", 60], category: ["choice", SKILL_CATEGORIES], level: ["choice", SKILL_LEVELS] }, ["name"]],
  projects: ["project", {
    title: ["text", 150], description: ["longtext", 2000], technologies: ["text", 300], url: ["url", 255],
  }, ["title"]],
  certifications: ["certification", {
    name: ["text", 150], issuer: ["text", 150], issue_date: ["month", 7], url: ["url", 255],
  }, ["name"]],
};
const LABELS = { education: "Education", experience: "Experience", skills: "Skill", projects: "Project", certifications: "Certification" };

const isUrl = (v) => /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(v);

function cleanText(value, maxLen, multiline = false) {
  if (value === null || value === undefined || typeof value === "object") return ["", false];
  let t = String(value).replace(/\r\n/g, "\n").replace(/\x00/g, "");
  if (!multiline) t = t.split(/\s+/).filter(Boolean).join(" ");
  else {
    t = t.split("\n").map((l) => l.trimEnd()).join("\n").trim();
    t = t.replace(/\n{3,}/g, "\n\n");
  }
  t = t.trim();
  return [t, t.length > maxLen];
}

const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);

/** Validate the editor JSON. Returns [cleaned, errors]. */
async function cleanPayload(models, payload) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [null, ["Invalid data."]];
  const cleaned = {};

  let [title, tooLong] = cleanText(payload.title, 120);
  if (!title) errors.push("Resume title is required.");
  else if (tooLong) errors.push("Resume title must be at most 120 characters.");
  cleaned.title = title.slice(0, 120);

  let role;
  [role, tooLong] = cleanText(payload.target_role, 120);
  if (tooLong) errors.push("Target role must be at most 120 characters.");
  cleaned.target_role = role.slice(0, 120) || null;

  const slug = String(payload.template ?? "");
  const template = /^[a-z0-9-]{1,30}$/.test(slug) ? await models.ResumeTemplate.findOne({ where: { slug, is_active: true } }) : null;
  if (!template) errors.push("Please choose a valid template.");
  cleaned.template = template;

  const personal = payload.personal && typeof payload.personal === "object" && !Array.isArray(payload.personal) ? payload.personal : {};
  cleaned.personal = {};
  for (const [field, [maxLen, required]] of Object.entries(PERSONAL_FIELDS)) {
    const [value, long] = cleanText(personal[field], maxLen, field === "summary");
    const label = capitalize(field.replaceAll("_", " ").replace("url", "URL")).replace("Url", "URL");
    if (required && !value) errors.push(`${label} is required.`);
    if (long) errors.push(`${label} must be at most ${maxLen} characters.`);
    if (value && field === "email" && !validator.isEmail(value, { allow_utf8_local_part: true })) errors.push("Email address is not valid.");
    if (value && field.endsWith("_url") && !isUrl(value)) errors.push(`${label} must start with http:// or https://.`);
    cleaned.personal[field] = value.slice(0, maxLen);
  }

  for (const [key, [, schema, required]] of Object.entries(SECTIONS)) {
    let items = payload[key] ?? [];
    if (!Array.isArray(items)) { errors.push(`Invalid ${LABELS[key].toLowerCase()} data.`); items = []; }
    if (items.length > MAX_ENTRIES) {
      errors.push(`At most ${MAX_ENTRIES} ${LABELS[key].toLowerCase()} entries are allowed.`);
      items = items.slice(0, MAX_ENTRIES);
    }
    cleaned[key] = [];
    items.forEach((item, i) => {
      const index = i + 1;
      if (!item || typeof item !== "object" || Array.isArray(item)) return;
      const entry = {};
      for (const [field, [kind, limit]] of Object.entries(schema)) {
        const raw = item[field];
        if (kind === "bool") { entry[field] = Boolean(raw); continue; }
        if (kind === "choice") {
          let value = String(raw ?? "");
          if (!limit.includes(value)) { errors.push(`${LABELS[key]} ${index}: invalid ${field}.`); value = limit[0]; }
          entry[field] = value;
          continue;
        }
        const [value, long] = cleanText(raw, limit, kind === "longtext");
        const label = field.replaceAll("_", " ");
        if (long) errors.push(`${LABELS[key]} ${index}: ${label} must be at most ${limit} characters.`);
        if (value && kind === "month" && !MONTH_RE.test(value)) errors.push(`${LABELS[key]} ${index}: ${label} must be a month (YYYY-MM).`);
        if (value && kind === "url" && !isUrl(value)) errors.push(`${LABELS[key]} ${index}: URL must start with http:// or https://.`);
        entry[field] = value.slice(0, limit);
      }
      // Completely empty entries are ignored (e.g. an "Add" click with nothing typed)
      if (!Object.entries(entry).some(([k, v]) => !["category", "level", "current"].includes(k) && v)) return;
      for (const field of required) if (!entry[field]) errors.push(`${LABELS[key]} ${index}: ${field.replaceAll("_", " ")} is required.`);
      if (entry.start && entry.end && !entry.current && entry.end < entry.start) errors.push(`${LABELS[key]} ${index}: end date is before start date.`);
      if (entry.current) entry.end = "";
      cleaned[key].push(entry);
    });
  }
  return [cleaned, errors];
}

/** Write validated data into a GeneratedResume (sections are replaced). */
async function applyPayload(models, resume, cleaned, transaction) {
  resume.title = cleaned.title;
  resume.target_role = cleaned.target_role;
  resume.template_id = cleaned.template.id;
  resume.template = cleaned.template;
  for (const [field, value] of Object.entries(cleaned.personal)) resume[field] = field === "full_name" ? value : (value || null);
  resume.content_updated_at = new Date();
  await resume.save({ transaction });
  await models.ResumeSection.destroy({ where: { generated_resume_id: resume.id }, transaction });
  const rows = [];
  for (const [key, [sectionType]] of Object.entries(SECTIONS)) {
    cleaned[key].forEach((entry, position) => rows.push({ generated_resume_id: resume.id, section_type: sectionType, position, data: entry }));
  }
  if (rows.length) await models.ResumeSection.bulkCreate(rows, { transaction });
}

/** Serialise for the editor / preview / PDF (same structure as the payload). */
function resumeToDict(resume) {
  const data = {
    id: resume.id,
    title: resume.title,
    target_role: resume.target_role || "",
    template: resume.template.slug,
    personal: Object.fromEntries(Object.keys(PERSONAL_FIELDS).map((f) => [f, resume[f] || ""])),
  };
  for (const [key, [sectionType]] of Object.entries(SECTIONS)) {
    data[key] = resume.entries(sectionType).sort((a, b) => a.position - b.position).map((s) => ({ ...s.data }));
  }
  return data;
}

/** Sections for a new resume from data the student has ALREADY entered in their profile. */
function prefillFromProfile(resume, user) {
  Object.assign(resume, {
    full_name: user.full_name, email: user.email, phone: user.phone, address: user.location,
    linkedin_url: user.linkedin_url || null, portfolio_url: user.github_url || null, summary: user.bio,
    target_role: user.career_goal ? user.career_goal.slice(0, 120) : null,
  });
  const sections = [];
  // degree and institution are required in the builder, so only prefill an entry that is complete
  if (user.institution && user.education_level) {
    sections.push({ section_type: "education", position: 0, data: {
      degree: user.education_level || "", institution: user.institution || "", field: user.field_of_study || "",
      start: "", end: user.graduation_year ? `${user.graduation_year}-06` : "", current: false, grade: "",
    } });
  }
  const levelMap = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
  [...(user.skills || [])].sort((a, b) => (a.skill.name < b.skill.name ? -1 : 1)).forEach((us, position) => {
    sections.push({ section_type: "skill", position, data: {
      name: us.skill.name, category: us.skill.category === "Soft Skills" ? "soft" : "technical", level: levelMap[us.proficiency] || "",
    } });
  });
  return sections;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function formatMonth(value) {
  if (!value || !MONTH_RE.test(value)) return value || "";
  const [year, month] = value.split("-");
  return `${MONTHS[parseInt(month, 10) - 1]} ${year}`;
}
function dateRange(entry) {
  const start = formatMonth(entry.start);
  const end = entry.current ? "Present" : formatMonth(entry.end);
  if (start && end) return `${start} – ${end}`;
  return start || end;
}
function bulletLines(text) {
  return String(text || "").split("\n").map((l) => l.trim().replace(/^[-•*·]+/, "").trim()).filter(Boolean);
}

/** Plain-text version of a built resume (used as context for AI prompts). */
function toPlainText(data) {
  const p = data.personal;
  const out = [p.full_name, [p.email, p.phone, p.address, p.linkedin_url, p.portfolio_url].filter(Boolean).join(" | ")];
  if (p.summary) out.push("", "SUMMARY", p.summary);
  if (data.experience.length) {
    out.push("", "EXPERIENCE");
    for (const e of data.experience) {
      out.push(`${e.job_title} — ${e.company} (${dateRange(e)})`);
      for (const line of [...bulletLines(e.responsibilities), ...bulletLines(e.achievements)]) out.push(`- ${line}`);
    }
  }
  if (data.education.length) {
    out.push("", "EDUCATION");
    for (const e of data.education) {
      out.push(`${e.degree} ${e.field ? `in ${e.field}` : ""}, ${e.institution} (${dateRange(e)}) ${e.grade}`.trim());
    }
  }
  if (data.skills.length) out.push("", "SKILLS", data.skills.map((s) => s.name).join(", "));
  if (data.projects.length) {
    out.push("", "PROJECTS");
    for (const pr of data.projects) out.push(`${pr.title}: ${pr.description} [${pr.technologies}]`);
  }
  if (data.certifications.length) {
    out.push("", "CERTIFICATIONS");
    for (const c of data.certifications) out.push(`${c.name} — ${c.issuer} ${formatMonth(c.issue_date)}`);
  }
  return out.join("\n").trim();
}

const todayMonth = () => new Date().toISOString().slice(0, 7);

module.exports = {
  MAX_ENTRIES, SKILL_CATEGORIES, SKILL_LEVELS, PERSONAL_FIELDS, SECTIONS, cleanPayload, applyPayload, resumeToDict,
  prefillFromProfile, formatMonth, dateRange, bulletLines, toPlainText, todayMonth,
};
