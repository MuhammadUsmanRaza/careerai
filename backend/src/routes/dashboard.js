"use strict";
/** Student dashboard and profile management API. */
const { loginRequired, studentRequired } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { strftime } = require("../lib/dates");
const { AddSkillForm, ChangePasswordForm, ProfileForm, EDUCATION_LEVELS } = require("../schemas");
const { getOrCreateSkill, rankJobs } = require("../services/recommendation");
const serialize = require("../lib/serialize");

/** Python's Counter.most_common(): highest count first, ties keep first-seen order. */
function mostCommon(counter, n) {
  return [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

module.exports = function dashboardRoutes({ router, models }) {
  const { route } = router;
  const {
    CareerRecommendation, GeneratedResume, Interview, Job, LearningRoadmap, Resume, ResumeAnalysis, Skill, UserSkill,
  } = models;

  /** Latest events across all modules; `url` is a route in the React app. */
  async function recentActivity(user, limit = 8) {
    const where = { user_id: user.id };
    const events = [];
    for (const r of await Resume.findAll({ where, order: [["uploaded_at", "DESC"]], limit })) {
      events.push({ time: r.uploaded_at, icon: "file-earmark-arrow-up", color: "primary",
        text: `Uploaded resume “${r.original_filename}”`, url: `/resume/${r.id}` });
    }
    for (const a of await ResumeAnalysis.findAll({ where, order: [["created_at", "DESC"]], limit })) {
      events.push({ time: a.created_at, icon: "clipboard-data", color: "purple",
        text: `Resume analysed — score ${a.overall_score}/100`, url: `/resume/${a.resume_id}` });
    }
    for (const i of await Interview.findAll({ where, order: [["started_at", "DESC"]], limit })) {
      const done = i.status === Interview.STATUS_COMPLETED;
      events.push({ time: i.completed_at || i.started_at, icon: "chat-square-dots", color: "info",
        text: done ? `Completed ${i.difficulty} interview for ${i.job_role} — ${i.overall_score}/100` : `Started ${i.difficulty} interview for ${i.job_role}`,
        url: i.status === Interview.STATUS_IN_PROGRESS ? `/interview/${i.id}/chat` : `/interview/${i.id}/results` });
    }
    for (const rm of await LearningRoadmap.findAll({ where, order: [["created_at", "DESC"]], limit })) {
      events.push({ time: rm.created_at, icon: "signpost-split", color: "success",
        text: `Generated learning roadmap for ${rm.target_role}`, url: `/career/roadmaps/${rm.id}` });
    }
    for (const g of await GeneratedResume.findAll({ where, order: [["updated_at", "DESC"]], limit })) {
      events.push({ time: g.updated_at, icon: "file-earmark-richtext", color: "purple",
        text: `Edited built resume “${g.title}”`, url: `/builder/${g.id}/edit` });
    }
    const latestBatch = await CareerRecommendation.findOne({ where, order: [["created_at", "DESC"]] });
    if (latestBatch) {
      events.push({ time: latestBatch.created_at, icon: "compass", color: "warning",
        text: "Received AI career recommendations", url: "/career" });
    }
    events.sort((a, b) => new Date(b.time) - new Date(a.time));
    return events.slice(0, limit);
  }

  route("GET", "/api/dashboard", loginRequired, async (req, res) => {
    if (req.user.is_admin) throw new HttpError(403, "Administrators use the admin dashboard.");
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
    const careers = latestRec ? await CareerRecommendation.findAll({
      where: { user_id: user.id, batch_id: latestRec.batch_id }, order: [["match_score", "DESC"]], limit: 3,
    }) : [];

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

    return res.json({
      ok: true,
      completion: user.profile_completion(),
      latest_analysis: serialize.analysis(latestAnalysis),
      interviews_completed: completed.length,
      avg_interview: avgInterview,
      skill_count: user.skills.length,
      job_matches: jobMatches.map(serialize.match),
      careers: careers.map(serialize.careerRecommendation),
      skill_suggestions: skillSuggestions,
      activities: await recentActivity(user),
      charts,
      roadmap: roadmap ? serialize.roadmap(roadmap) : null,
    });
  });

  // ------------------------------------------------------------------ profile
  const profilePayload = async (user) => ({
    ok: true,
    profile: serialize.profile(user),
    education_levels: EDUCATION_LEVELS,
    all_skills: (await Skill.findAll({ attributes: ["name"], order: [["name", "ASC"]] })).map((s) => s.name),
  });
  const reloadSkills = (user) => user.reload({ include: [{ association: "skills", include: ["skill"] }] });

  route("GET", "/api/profile", studentRequired, async (req, res) => res.json(await profilePayload(req.user)));

  route("PUT", "/api/profile", studentRequired, async (req, res) => {
    const user = req.user;
    const form = new ProfileForm(req).check();
    form.populate_obj(user);
    user.full_name = user.full_name.trim();
    await user.save();
    return res.json({ ...(await profilePayload(user)), message: "Profile updated." });
  });

  route("POST", "/api/profile/password", studentRequired, async (req, res) => {
    const user = req.user;
    const form = new ChangePasswordForm(req).check();
    if (!user.check_password(form.current_password.data)) {
      form.addError("current_password", "Current password is incorrect.");
      throw form.failure();
    }
    user.set_password(form.new_password.data);
    await user.save();
    // re-issue this session; all other sessions and remember-me cookies are now invalid
    req.login(user, req.session.remember);
    return res.json({ ok: true, message: "Password changed successfully. Other devices have been signed out." });
  });

  route("POST", "/api/profile/skills", studentRequired, async (req, res) => {
    const form = new AddSkillForm(req);
    if (!form.validate()) throw form.failure(`Could not add skill: ${Object.values(form.errors).flat().join("; ")}`);
    const skill = await getOrCreateSkill(models, form.name.data);
    if (!skill) throw new HttpError(422, "Please enter a skill name.");
    const existing = await UserSkill.findOne({ where: { user_id: req.user.id, skill_id: skill.id } });
    let message;
    if (existing) {
      existing.proficiency = form.proficiency.data;
      await existing.save();
      message = `Updated ${skill.name} to ${form.proficiency.data}.`;
    } else {
      await UserSkill.create({ user_id: req.user.id, skill_id: skill.id, proficiency: form.proficiency.data, source: "manual" });
      message = `Added ${skill.name} to your skills.`;
    }
    await reloadSkills(req.user);
    return res.json({ ok: true, message, skills: serialize.userSkills(req.user), completion: req.user.profile_completion() });
  });

  route("DELETE", "/api/profile/skills/:user_skill_id", studentRequired, async (req, res) => {
    const us = await UserSkill.findOne({ where: { id: parseInt(req.params.user_skill_id, 10), user_id: req.user.id }, include: ["skill"] });
    if (!us) throw new HttpError(404);
    const name = us.skill.name;
    await us.destroy();
    await reloadSkills(req.user);
    return res.json({ ok: true, message: `Removed ${name}.`, skills: serialize.userSkills(req.user), completion: req.user.profile_completion() });
  });
};
