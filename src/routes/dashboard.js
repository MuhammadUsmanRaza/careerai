"use strict";
/** Landing page, student dashboard and profile management. */
const { render, redirect, loginRequired, studentRequired } = require("../lib/router");
const { AddSkillForm, ChangePasswordForm, EmptyForm, ProfileForm } = require("../forms");
const { getOrCreateSkill, rankJobs } = require("../services/recommendation");
const { strftime } = require("../lib/templating");
const { HttpError } = require("../lib/http");

/** Python's Counter.most_common(): highest count first, ties keep first-seen order. */
function mostCommon(counter, n) {
  return [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

module.exports = function dashboardRoutes({ router, models }) {
  const { route, urlFor } = router;
  const {
    CareerRecommendation, GeneratedResume, Interview, Job, LearningRoadmap, Resume, ResumeAnalysis, Skill, UserSkill,
  } = models;

  route("GET", "/", "dashboard.landing", (req, res) => {
    if (req.user) return redirect(res, urlFor(req.user.is_admin ? "admin.dashboard" : "dashboard.index"));
    return render(req, res, "landing.html");
  });

  async function recentActivity(user, limit = 8) {
    const where = { user_id: user.id };
    const events = [];
    for (const r of await Resume.findAll({ where, order: [["uploaded_at", "DESC"]], limit })) {
      events.push({ time: r.uploaded_at, icon: "file-earmark-arrow-up", color: "primary",
        text: `Uploaded resume “${r.original_filename}”`, url: urlFor("resume.view", { resume_id: r.id }) });
    }
    for (const a of await ResumeAnalysis.findAll({ where, order: [["created_at", "DESC"]], limit })) {
      events.push({ time: a.created_at, icon: "clipboard-data", color: "purple",
        text: `Resume analysed — score ${a.overall_score}/100`, url: urlFor("resume.view", { resume_id: a.resume_id }) });
    }
    for (const i of await Interview.findAll({ where, order: [["started_at", "DESC"]], limit })) {
      const text = i.status === Interview.STATUS_COMPLETED
        ? `Completed ${i.difficulty} interview for ${i.job_role} — ${i.overall_score}/100`
        : `Started ${i.difficulty} interview for ${i.job_role}`;
      events.push({ time: i.completed_at || i.started_at, icon: "chat-square-dots", color: "info", text,
        url: urlFor("interview.view", { interview_id: i.id }) });
    }
    for (const rm of await LearningRoadmap.findAll({ where, order: [["created_at", "DESC"]], limit })) {
      events.push({ time: rm.created_at, icon: "signpost-split", color: "success",
        text: `Generated learning roadmap for ${rm.target_role}`, url: urlFor("career.roadmap_view", { roadmap_id: rm.id }) });
    }
    for (const g of await GeneratedResume.findAll({ where, order: [["updated_at", "DESC"]], limit })) {
      events.push({ time: g.updated_at, icon: "file-earmark-richtext", color: "purple",
        text: `Edited built resume “${g.title}”`, url: urlFor("builder.edit", { resume_id: g.id }) });
    }
    const latestBatch = await CareerRecommendation.findOne({ where, order: [["created_at", "DESC"]] });
    if (latestBatch) {
      events.push({ time: latestBatch.created_at, icon: "compass", color: "warning",
        text: "Received AI career recommendations", url: urlFor("career.guidance") });
    }
    events.sort((a, b) => new Date(b.time) - new Date(a.time));
    return events.slice(0, limit);
  }

  route("GET", "/dashboard", "dashboard.index", loginRequired, async (req, res) => {
    if (req.user.is_admin) return redirect(res, urlFor("admin.dashboard"));
    const user = req.user;

    const analyses = await ResumeAnalysis.findAll({ where: { user_id: user.id }, order: [["created_at", "ASC"], ["id", "ASC"]] });
    const latestAnalysis = analyses.length ? analyses[analyses.length - 1] : null;

    const completed = await Interview.findAll({
      where: { user_id: user.id, status: Interview.STATUS_COMPLETED }, order: [["completed_at", "ASC"]],
    });
    const avgInterview = completed.length
      ? Math.round(completed.reduce((s, i) => s + i.overall_score, 0) / completed.length) : null;

    let jobMatches = [];
    if (user.skills.length) {
      const jobs = await Job.findAll({
        where: { is_active: true }, include: [{ association: "skills", include: ["skill"] }], order: [["id", "ASC"]],
      });
      jobMatches = rankJobs(user, jobs, 3);
    }

    const latestRec = await CareerRecommendation.findOne({ where: { user_id: user.id }, order: [["created_at", "DESC"]] });
    let careers = [];
    if (latestRec) {
      careers = await CareerRecommendation.findAll({
        where: { user_id: user.id, batch_id: latestRec.batch_id }, order: [["match_score", "DESC"]], limit: 3,
      });
    }

    // Skill suggestions: gaps reported by the latest resume analysis + gaps in best-matching jobs
    const owned = new Set(user.skill_names().map((n) => n.toLowerCase()));
    const counter = new Map();
    const bump = (s, n) => counter.set(s, (counter.get(s) || 0) + n);
    if (latestAnalysis) for (const s of latestAnalysis.missing_skills || []) bump(s, 2);
    for (const m of jobMatches) for (const s of m.missing) bump(s.name, 1);
    const skillSuggestions = mostCommon(counter, 12).map(([s]) => s).filter((s) => !owned.has(s.toLowerCase())).slice(0, 6);

    const categoryCounts = new Map();
    for (const us of user.skills) categoryCounts.set(us.skill.category, (categoryCounts.get(us.skill.category) || 0) + 1);
    const last10 = (arr) => arr.slice(-10);
    const charts = {
      interviews: { labels: last10(completed).map((i) => strftime(i.completed_at, "%d %b")), scores: last10(completed).map((i) => i.overall_score) },
      resumes: { labels: last10(analyses).map((a) => strftime(a.created_at, "%d %b")), scores: last10(analyses).map((a) => a.overall_score) },
      skills: { labels: [...categoryCounts.keys()], counts: [...categoryCounts.values()] },
    };

    const roadmap = await LearningRoadmap.findOne({
      where: { user_id: user.id }, order: [["created_at", "DESC"]], include: ["items"],
    });

    return render(req, res, "dashboard/index.html", {
      completion: user.profile_completion(),
      latest_analysis: latestAnalysis,
      interviews_completed: completed.length,
      avg_interview: avgInterview,
      job_matches: jobMatches,
      careers,
      skill_suggestions: skillSuggestions,
      activities: await recentActivity(user),
      charts,
      roadmap,
    });
  });

  route(["GET", "POST"], "/profile", "dashboard.profile", studentRequired, async (req, res) => {
    const user = req.user;
    const form = new ProfileForm(req, { obj: user, prefix: "profile" });
    const pwForm = new ChangePasswordForm(req, { prefix: "pw" });
    const skillForm = new AddSkillForm(req, { prefix: "skill" });

    if (form.submit.data && form.validate_on_submit()) {
      form.populate_obj(user);
      user.full_name = user.full_name.trim();
      await user.save();
      req.flash("Profile updated.", "success");
      return redirect(res, urlFor("dashboard.profile"));
    }

    if (pwForm.submit.data && pwForm.validate_on_submit()) {
      if (!user.check_password(pwForm.current_password.data)) {
        pwForm.current_password.errors.push("Current password is incorrect.");
      } else {
        user.set_password(pwForm.new_password.data);
        await user.save();
        // re-issue this session; all other sessions and remember-me cookies are now invalid
        req.login(user, req.session.remember);
        req.flash("Password changed successfully. Other devices have been signed out.", "success");
        return redirect(res, urlFor("dashboard.profile"));
      }
    }

    const allSkills = await Skill.findAll({ order: [["name", "ASC"]] });
    return render(req, res, "dashboard/profile.html", {
      form, pw_form: pwForm, skill_form: skillForm, all_skills: allSkills, delete_form: new EmptyForm(req),
      completion: user.profile_completion(),
    });
  });

  route("POST", "/profile/skills", "dashboard.add_skill", studentRequired, async (req, res) => {
    const form = new AddSkillForm(req, { prefix: "skill" });
    if (form.validate_on_submit()) {
      const skill = await getOrCreateSkill(models, form.name.data);
      if (!skill) {
        req.flash("Please enter a skill name.", "warning");
      } else {
        const existing = await UserSkill.findOne({ where: { user_id: req.user.id, skill_id: skill.id } });
        if (existing) {
          existing.proficiency = form.proficiency.data;
          await existing.save();
          req.flash(`Updated ${skill.name} to ${form.proficiency.data}.`, "info");
        } else {
          await UserSkill.create({ user_id: req.user.id, skill_id: skill.id, proficiency: form.proficiency.data, source: "manual" });
          req.flash(`Added ${skill.name} to your skills.`, "success");
        }
      }
    } else {
      req.flash(`Could not add skill: ${Object.values(form.errors).flat().join("; ")}`, "danger");
    }
    return redirect(res, `${urlFor("dashboard.profile")}#skills`);
  });

  route("POST", "/profile/skills/:user_skill_id/delete", "dashboard.delete_skill", studentRequired, async (req, res) => {
    const form = new EmptyForm(req);
    if (form.validate_on_submit()) {
      const us = await UserSkill.findOne({ where: { id: parseInt(req.params.user_skill_id, 10), user_id: req.user.id }, include: ["skill"] });
      if (!us) throw new HttpError(404);
      const name = us.skill.name;
      await us.destroy();
      req.flash(`Removed ${name}.`, "info");
    }
    return redirect(res, `${urlFor("dashboard.profile")}#skills`);
  });
};
