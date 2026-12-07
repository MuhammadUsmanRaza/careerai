"use strict";
/** AI Resume Analyzer API: upload, extract, analyse, review. */
const fs = require("fs");
const { studentRequired, getOwnedOr404, fileUpload } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { ResumeUploadForm } = require("../schemas");
const files = require("../services/resumeFiles");
const { getOrCreateSkill } = require("../services/recommendation");
const serialize = require("../lib/serialize");

module.exports = function resumeRoutes({ router, models, config, logger, ai }) {
  const { route } = router;
  const { GeneratedResume, Resume, ResumeAnalysis, UserSkill } = models;

  /** Resume with its analyses, newest first (resume.latest_analysis). */
  async function ownedResume(req) {
    const resume = await getOwnedOr404(Resume, req.params.resume_id, req, { include: ["analyses"] });
    resume.analyses.sort((a, b) => b.created_at - a.created_at || b.id - a.id);
    return resume;
  }

  /** Call the AI for a resume and persist the result. Throws AIServiceError. */
  async function runAnalysis(req, resume) {
    const result = await ai.analyzeResume(resume.extracted_text, resume.target_role, req.user.id);
    return ResumeAnalysis.create({ resume_id: resume.id, user_id: resume.user_id, model_name: ai.modelName(), ...result });
  }

  route("GET", "/api/resumes", studentRequired, async (req, res) => {
    const resumes = await Resume.findAll({ where: { user_id: req.user.id }, order: [["uploaded_at", "DESC"]], include: ["analyses"] });
    for (const r of resumes) r.analyses.sort((a, b) => b.created_at - a.created_at || b.id - a.id);
    return res.json({ ok: true, resumes: resumes.map(serialize.resume) });
  });

  route("POST", "/api/resumes", studentRequired, fileUpload("resume", config), async (req, res) => {
    const form = new ResumeUploadForm(req).check();
    let meta;
    try {
      meta = files.validateUpload(req.file || null, config);
    } catch (e) {
      if (!(e instanceof files.ResumeError)) throw e;
      throw new HttpError(422, e.message);
    }
    const stored = files.saveUpload(req.file, meta.ext, config);
    let text;
    try {
      text = await files.extractText(stored, meta.ext, config, logger);
    } catch (e) {
      files.deleteFile(stored, config, logger);
      if (!(e instanceof files.ResumeError)) throw e;
      throw new HttpError(422, e.message);
    }
    const resume = await Resume.create({
      user_id: req.user.id, original_filename: meta.safeName, stored_filename: stored, file_type: meta.ext,
      file_size: meta.size, extracted_text: text, word_count: text.split(/\s+/).filter(Boolean).length,
      target_role: (form.target_role.data || "").trim() || null,
    });
    try {
      await runAnalysis(req, resume);
      return res.status(201).json({ ok: true, resume_id: resume.id, message: "Your resume has been analysed." });
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      // The upload itself succeeded: the student can retry the analysis from the result page
      return res.status(201).json({ ok: true, resume_id: resume.id, warning: `Resume uploaded, but AI analysis failed: ${e.message}` });
    }
  });

  route("GET", "/api/resumes/:resume_id", studentRequired, async (req, res) => {
    const resume = await ownedResume(req);
    const analysis = resume.latest_analysis;
    const owned = new Set(req.user.skill_names().map((n) => n.toLowerCase()));
    const newSkills = analysis ? (analysis.detected_skills || []).filter((s) => !owned.has(s.toLowerCase())) : [];
    const built = await GeneratedResume.findOne({ where: { user_id: req.user.id, analysis_resume_id: resume.id } });
    return res.json({
      ok: true,
      resume: serialize.resume(resume),
      analysis: serialize.analysis(analysis),
      new_skills: newSkills,
      built: built ? { id: built.id, title: built.title } : null,
    });
  });

  route("POST", "/api/resumes/:resume_id/analyze", studentRequired, async (req, res) => {
    const resume = await ownedResume(req);
    try {
      await runAnalysis(req, resume);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw new HttpError(503, `AI analysis failed: ${e.message}`, { retryable: e.retryable });
    }
    return res.json({ ok: true, message: "Analysis complete." });
  });

  route("POST", "/api/resumes/:resume_id/import-skills", studentRequired, async (req, res) => {
    const resume = await ownedResume(req);
    const analysis = resume.latest_analysis;
    if (!analysis) throw new HttpError(400, "This resume has not been analysed yet.");
    let added = 0;
    for (const name of analysis.detected_skills || []) {
      const skill = await getOrCreateSkill(models, name);
      if (skill && !(await UserSkill.findOne({ where: { user_id: req.user.id, skill_id: skill.id } }))) {
        await UserSkill.create({ user_id: req.user.id, skill_id: skill.id, proficiency: "intermediate", source: "resume" });
        added += 1;
      }
    }
    return res.json({
      ok: true, added,
      message: added ? `Added ${added} skill(s) from your resume to your profile.` : "All detected skills are already in your profile.",
    });
  });

  route("GET", "/api/resumes/:resume_id/download", studentRequired, async (req, res) => {
    const resume = await getOwnedOr404(Resume, req.params.resume_id, req);
    const p = files.filePath(resume.stored_filename, config);
    if (!fs.existsSync(p)) throw new HttpError(404, "The resume file is no longer available.");
    return res.download(p, resume.original_filename);
  });

  route("DELETE", "/api/resumes/:resume_id", studentRequired, async (req, res) => {
    const resume = await getOwnedOr404(Resume, req.params.resume_id, req);
    const stored = resume.stored_filename;
    await resume.destroy();
    files.deleteFile(stored, config, logger);
    return res.json({ ok: true, message: "Resume and its analyses were deleted." });
  });
};
