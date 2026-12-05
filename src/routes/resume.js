"use strict";
/** AI Resume Analyzer: upload, extract, analyse, review. */
const { render, redirect, studentRequired, getOwnedOr404, fileUpload } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { EmptyForm, ResumeUploadForm } = require("../forms");
const files = require("../services/resumeFiles");
const { getOrCreateSkill } = require("../services/recommendation");

module.exports = function resumeRoutes({ router, models, config, logger, ai }) {
  const { route, urlFor } = router;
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

  route(["GET", "POST"], "/resume/", "resume.upload", studentRequired, fileUpload("resume", config), async (req, res) => {
    const form = new ResumeUploadForm(req);
    if (form.validate_on_submit()) {
      const file = form.resume.data;
      let meta;
      try {
        meta = files.validateUpload(file, config);
      } catch (e) {
        if (!(e instanceof files.ResumeError)) throw e;
        req.flash(e.message, "danger");
        return redirect(res, urlFor("resume.upload"));
      }
      const stored = files.saveUpload(file, meta.ext, config);
      let text;
      try {
        text = await files.extractText(stored, meta.ext, config, logger);
      } catch (e) {
        files.deleteFile(stored, config, logger);
        if (!(e instanceof files.ResumeError)) throw e;
        req.flash(e.message, "danger");
        return redirect(res, urlFor("resume.upload"));
      }
      const resume = await Resume.create({
        user_id: req.user.id, original_filename: meta.safeName, stored_filename: stored, file_type: meta.ext,
        file_size: meta.size, extracted_text: text, word_count: text.split(/\s+/).filter(Boolean).length,
        target_role: (form.target_role.data || "").trim() || null,
      });
      try {
        await runAnalysis(req, resume);
        req.flash("Your resume has been analysed.", "success");
      } catch (e) {
        if (!(e instanceof ai.AIServiceError)) throw e;
        req.flash(`Resume uploaded, but AI analysis failed: ${e.message}`, "danger");
      }
      return redirect(res, urlFor("resume.view", { resume_id: resume.id }));
    }
    const resumes = await Resume.findAll({ where: { user_id: req.user.id }, order: [["uploaded_at", "DESC"]], include: ["analyses"] });
    for (const r of resumes) r.analyses.sort((a, b) => b.created_at - a.created_at || b.id - a.id);
    return render(req, res, "resume/upload.html", { form, resumes, delete_form: new EmptyForm(req) });
  });

  route("GET", "/resume/:resume_id", "resume.view", studentRequired, async (req, res) => {
    const resume = await ownedResume(req);
    const analysis = resume.latest_analysis;
    const owned = new Set(req.user.skill_names().map((n) => n.toLowerCase()));
    const newSkills = analysis ? (analysis.detected_skills || []).filter((s) => !owned.has(s.toLowerCase())) : [];
    const built = await GeneratedResume.findOne({ where: { user_id: req.user.id, analysis_resume_id: resume.id } });
    return render(req, res, "resume/result.html", { resume, analysis, new_skills: newSkills, action_form: new EmptyForm(req), built });
  });

  route("POST", "/resume/:resume_id/analyze", "resume.analyze", studentRequired, async (req, res) => {
    const resume = await ownedResume(req);
    try {
      await runAnalysis(req, resume);
      req.flash("Analysis complete.", "success");
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      req.flash(`AI analysis failed: ${e.message}`, "danger");
    }
    return redirect(res, urlFor("resume.view", { resume_id: resume.id }));
  });

  route("POST", "/resume/:resume_id/import-skills", "resume.import_skills", studentRequired, async (req, res) => {
    const resume = await ownedResume(req);
    const analysis = resume.latest_analysis;
    if (!analysis) throw new HttpError(400);
    let added = 0;
    for (const name of analysis.detected_skills || []) {
      const skill = await getOrCreateSkill(models, name);
      if (skill && !(await UserSkill.findOne({ where: { user_id: req.user.id, skill_id: skill.id } }))) {
        await UserSkill.create({ user_id: req.user.id, skill_id: skill.id, proficiency: "intermediate", source: "resume" });
        added += 1;
      }
    }
    req.flash(added ? `Added ${added} skill(s) from your resume to your profile.` : "All detected skills are already in your profile.",
      added ? "success" : "info");
    return redirect(res, urlFor("resume.view", { resume_id: resume.id }));
  });

  route("GET", "/resume/:resume_id/download", "resume.download", studentRequired, async (req, res) => {
    const resume = await getOwnedOr404(Resume, req.params.resume_id, req);
    const p = files.filePath(resume.stored_filename, config);
    if (!require("fs").existsSync(p)) throw new HttpError(404);
    return res.download(p, resume.original_filename);
  });

  route("POST", "/resume/:resume_id/delete", "resume.delete", studentRequired, async (req, res) => {
    const resume = await getOwnedOr404(Resume, req.params.resume_id, req);
    const stored = resume.stored_filename;
    await resume.destroy();
    files.deleteFile(stored, config, logger);
    req.flash("Resume and its analyses were deleted.", "info");
    return redirect(res, urlFor("resume.upload"));
  });
};
