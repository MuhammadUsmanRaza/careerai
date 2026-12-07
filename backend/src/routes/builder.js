"use strict";
/** AI Resume Builder API: templates, editor data, autosave, AI writing assistant, PDF, management, analysis. */
const fs = require("fs");
const crypto = require("crypto");
const { studentRequired, getOwnedOr404 } = require("../lib/router");
const { HttpError, str } = require("../lib/http");
const rbs = require("../services/builder");
const pdf = require("../services/pdf");
const files = require("../services/resumeFiles");
const serialize = require("../lib/serialize");

module.exports = function builderRoutes({ router, models, db, config, logger, ai }) {
  const { route } = router;
  const { GeneratedResume, Resume, ResumeAnalysis, ResumeSection, ResumeTemplate } = models;

  const templates = () => ResumeTemplate.findAll({ where: { is_active: true }, order: [["sort_order", "ASC"]] });
  const jsonBody = (req) => (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : null);
  const aiFailure = (e) => new HttpError(503, e.message, { retryable: e.retryable });

  /** A built resume with its template and sections (needed by resumeToDict and the PDF). */
  const ownedBuilt = (req, extra = []) => getOwnedOr404(GeneratedResume, req.params.resume_id, req, {
    include: ["template", "sections", ...extra],
  });

  // ------------------------------------------------------------------ my resumes & template selection
  route("GET", "/api/builder", studentRequired, async (req, res) => {
    const resumes = await GeneratedResume.findAll({
      where: { user_id: req.user.id }, order: [["updated_at", "DESC"]],
      include: ["template", "sections", { association: "analysis_resume", include: ["analyses"] }],
    });
    for (const r of resumes) if (r.analysis_resume) r.analysis_resume.analyses.sort((a, b) => b.created_at - a.created_at || b.id - a.id);
    return res.json({ ok: true, resumes: resumes.map(serialize.builtResume) });
  });

  route("GET", "/api/builder/templates", studentRequired, async (req, res) => {
    return res.json({ ok: true, templates: (await templates()).map(serialize.template) });
  });

  route("POST", "/api/builder", studentRequired, async (req, res) => {
    const template = (await templates()).find((t) => t.slug === str(req.body.template));
    if (!template) throw new HttpError(422, "Please choose a template.");
    const title = str(req.body.title).split(/\s+/).filter(Boolean).join(" ").slice(0, 120) || `${req.user.first_name}'s resume`;
    const resume = GeneratedResume.build({ user_id: req.user.id, template_id: template.id, title, full_name: req.user.full_name });
    const prefill = req.body.prefill === true || req.body.prefill === "y";
    const sections = prefill ? rbs.prefillFromProfile(resume, req.user) : [];
    await db.sequelize.transaction(async (transaction) => {
      await resume.save({ transaction });
      if (sections.length) await ResumeSection.bulkCreate(sections.map((s) => ({ ...s, generated_resume_id: resume.id })), { transaction });
    });
    return res.status(201).json({ ok: true, id: resume.id, message: "Resume created. Fill in each step — the preview updates as you type." });
  });

  // ------------------------------------------------------------------ editor
  route("GET", "/api/builder/:resume_id", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    let analysis = null;
    if (resume.analysis_resume_id) {
      analysis = await ResumeAnalysis.findOne({ where: { resume_id: resume.analysis_resume_id }, order: [["created_at", "DESC"], ["id", "DESC"]] });
    }
    return res.json({
      ok: true,
      resume: rbs.resumeToDict(resume),
      meta: { analysis_resume_id: resume.analysis_resume_id, has_pdf: Boolean(resume.pdf_filename), pdf_is_stale: resume.pdf_is_stale },
      templates: (await templates()).map(serialize.template),
      analysis: serialize.analysis(analysis),
      skill_levels: rbs.SKILL_LEVELS.filter(Boolean),
    });
  });

  route("PUT", "/api/builder/:resume_id", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    const [cleaned, errors] = await rbs.cleanPayload(models, jsonBody(req));
    if (errors.length) throw new HttpError(422, "Please fix the highlighted problems.", { errors: errors.slice(0, 20) });
    await db.sequelize.transaction((transaction) => rbs.applyPayload(models, resume, cleaned, transaction));
    return res.json({ ok: true, saved_at: resume.content_updated_at, pdf_stale: resume.pdf_is_stale });
  });

  // ------------------------------------------------------------------ AI writing assistant
  route("POST", "/api/builder/:resume_id/ai/improve", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    const payload = jsonBody(req) || {};
    const field = payload.field;
    const mode = payload.mode ?? "improve";
    const text = String(payload.text ?? "").trim();
    if (typeof field !== "string" || !Object.hasOwn(ai.WRITING_FIELDS, field) || !["improve", "grammar"].includes(mode)) {
      throw new HttpError(400, "Unsupported request.");
    }
    if (text.length < 10) throw new HttpError(400, "Write at least a sentence first — the assistant improves your own text.");
    if (text.length > 3000) throw new HttpError(400, "Text is too long (maximum 3000 characters).");
    const raw = payload.context && typeof payload.context === "object" && !Array.isArray(payload.context) ? payload.context : {};
    const context = {};
    for (const [k, v] of Object.entries(raw).slice(0, 8)) if (v) context[String(k).slice(0, 40)] = String(v).slice(0, 300);
    if (resume.target_role && !("target role" in context)) context["target role"] = resume.target_role;
    try {
      const result = await ai.improveResumeText(field, mode, text, context, req.user.id);
      return res.json({ ok: true, ...result });
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw aiFailure(e);
    }
  });

  route("POST", "/api/builder/:resume_id/ai/skills", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    const data = rbs.resumeToDict(resume);
    const text = rbs.toPlainText(data);
    if (text.length < 80) {
      throw new HttpError(400, "Add your experience, projects or education first, then save — suggestions are based only on what you have written.");
    }
    const existing = data.skills.map((s) => s.name);
    let suggestions;
    try {
      suggestions = await ai.suggestResumeSkills(text, existing, resume.target_role, req.user.id);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw aiFailure(e);
    }
    const owned = new Set(existing.map((e) => e.toLowerCase()));
    return res.json({ ok: true, skills: suggestions.filter((s) => !owned.has(s.name.toLowerCase())) });
  });

  // ------------------------------------------------------------------ PDF
  /** (Re)generate the stored PDF. Returns the unsupported characters, if any. */
  async function generatePdf(resume) {
    const old = resume.pdf_filename;
    const { stored, unsupported } = await pdf.generateFor(resume, rbs.resumeToDict(resume), config);
    resume.pdf_filename = stored;
    resume.pdf_generated_at = new Date();
    await resume.save();
    pdf.deleteGenerated(old, config, logger);
    return [...unsupported];
  }
  const downloadName = (resume) => {
    const base = [...(resume.full_name || "")].map((c) => (/[\p{L}\p{N}]/u.test(c) ? c : "_")).join("").replace(/^_+|_+$/g, "") || "resume";
    return `${base}_Resume.pdf`;
  };

  route("POST", "/api/builder/:resume_id/pdf", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    const unsupported = await generatePdf(resume);
    return res.json({
      ok: true,
      download_url: `/api/builder/${resume.id}/download`,
      message: unsupported.length ? null : "PDF generated.",
      warning: unsupported.length
        ? `Some characters cannot be shown with the PDF fonts and were replaced with “?”: ${unsupported.sort().join(" ").slice(0, 60)}` : null,
    });
  });

  route("GET", "/api/builder/:resume_id/download", studentRequired, async (req, res) => {
    const resume = await getOwnedOr404(GeneratedResume, req.params.resume_id, req);
    if (!resume.pdf_filename || !fs.existsSync(pdf.generatedPath(resume.pdf_filename, config))) {
      throw new HttpError(404, "No PDF has been generated for this resume yet.");
    }
    res.type("application/pdf");
    return res.download(pdf.generatedPath(resume.pdf_filename, config), downloadName(resume));
  });

  // ------------------------------------------------------------------ management
  route("POST", "/api/builder/:resume_id/duplicate", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    const copy = await db.sequelize.transaction(async (transaction) => {
      const c = await GeneratedResume.create({
        user_id: resume.user_id, template_id: resume.template_id, title: `Copy of ${resume.title}`.slice(0, 120),
        target_role: resume.target_role, full_name: resume.full_name, email: resume.email, phone: resume.phone,
        address: resume.address, linkedin_url: resume.linkedin_url, portfolio_url: resume.portfolio_url, summary: resume.summary,
      }, { transaction });
      if (resume.sections.length) {
        await ResumeSection.bulkCreate(resume.sections.map((s) => ({
          generated_resume_id: c.id, section_type: s.section_type, position: s.position, data: { ...s.data },
        })), { transaction });
      }
      return c;
    });
    return res.status(201).json({ ok: true, id: copy.id, message: `Created “${copy.title}”.` });
  });

  route("DELETE", "/api/builder/:resume_id", studentRequired, async (req, res) => {
    const resume = await getOwnedOr404(GeneratedResume, req.params.resume_id, req);
    const stored = resume.pdf_filename;
    await resume.destroy();
    pdf.deleteGenerated(stored, config, logger);
    return res.json({ ok: true, message: "Resume deleted." });
  });

  // ------------------------------------------------------------------ hand-off to the AI Resume Analyzer
  route("POST", "/api/builder/:resume_id/analyze", studentRequired, async (req, res) => {
    const resume = await ownedBuilt(req);
    if (resume.pdf_is_stale || !resume.pdf_filename) await generatePdf(resume);

    // Copy the PDF into the analyzer's private storage (each module manages its own files)
    const stored = `${crypto.randomBytes(16).toString("hex")}.pdf`;
    fs.mkdirSync(config.UPLOAD_FOLDER, { recursive: true });
    fs.copyFileSync(pdf.generatedPath(resume.pdf_filename, config), files.filePath(stored, config));
    let text;
    try {
      text = await files.extractText(stored, "pdf", config, logger);
    } catch (e) {
      files.deleteFile(stored, config, logger);
      if (!(e instanceof files.ResumeError)) throw e;
      throw new HttpError(422, "Your resume needs more content before it can be analysed — add a summary, experience, education or projects, then try again.");
    }

    let target = resume.analysis_resume_id ? await Resume.findByPk(resume.analysis_resume_id) : null;
    const fields = {
      stored_filename: stored, extracted_text: text, file_size: fs.statSync(files.filePath(stored, config)).size,
      word_count: text.split(/\s+/).filter(Boolean).length, target_role: resume.target_role,
    };
    if (!target) {
      target = await Resume.create({ user_id: req.user.id, original_filename: downloadName(resume).slice(0, 255), file_type: "pdf", ...fields });
    } else {
      files.deleteFile(target.stored_filename, config, logger);
      Object.assign(target, fields, { uploaded_at: new Date() });
      await target.save();
    }
    resume.analysis_resume_id = target.id;
    await resume.save();

    try {
      const result = await ai.analyzeResume(target.extracted_text, target.target_role, req.user.id);
      await ResumeAnalysis.create({ resume_id: target.id, user_id: target.user_id, model_name: ai.modelName(), ...result });
      return res.json({ ok: true, resume_id: target.id, message: "Analysis complete. Use “Edit in Resume Builder” to apply the suggestions." });
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      return res.json({ ok: true, resume_id: target.id, warning: `The resume was prepared, but AI analysis failed: ${e.message}` });
    }
  });
};
