"use strict";
/** Admin API: statistics, students, activity, job listings and the skills catalogue. */
const { fn, col } = require("sequelize");
const { adminRequired } = require("../lib/router");
const { HttpError, toInt, str } = require("../lib/http");
const { strftime } = require("../lib/dates");
const { JobForm, RenameCategoryForm, SkillForm } = require("../schemas");
const { getOrCreateSkill, normalize } = require("../services/recommendation");
const files = require("../services/resumeFiles");
const pdf = require("../services/pdf");
const serialize = require("../lib/serialize");

/** One page of results plus the numbers the React pagination component needs. */
async function paginate(Model, req, options, perPage) {
  const total = await Model.count({ where: options.where });
  let page = toInt(req.query.page) || 1;
  if (page < 1) page = 1;
  const items = await Model.findAll({ ...options, limit: perPage, offset: (page - 1) * perPage });
  const pages = Math.ceil(total / perPage);
  return { items, pagination: { page, total, per_page: perPage, pages, has_prev: page > 1, has_next: page < pages } };
}

module.exports = function adminRoutes({ router, models, db, config, logger }) {
  const { route } = router;
  const { Op } = db;
  const {
    CareerRecommendation, Interview, Job, JobSkill, LearningRoadmap, Resume, ResumeAnalysis, Skill, User,
  } = models;

  async function avg(Model, column, where = {}) {
    const row = await Model.findOne({ attributes: [[fn("AVG", col(column)), "v"]], where, raw: true });
    return row && row.v !== null && row.v !== undefined ? Math.round(Number(row.v)) : null;
  }

  route("GET", "/api/admin/stats", adminRequired, async (req, res) => {
    const studentWhere = { role: User.ROLE_STUDENT };
    const done = { status: Interview.STATUS_COMPLETED };
    const batchRow = await CareerRecommendation.findOne({ attributes: [[fn("COUNT", fn("DISTINCT", col("batch_id"))), "n"]], raw: true });
    const stats = {
      users: await User.count(),
      students: await User.count({ where: studentWhere }),
      active_students: await User.count({ where: { ...studentWhere, is_active_account: true } }),
      resumes: await Resume.count(),
      analyses: await ResumeAnalysis.count(),
      avg_resume: await avg(ResumeAnalysis, "overall_score"),
      interviews: await Interview.count(),
      interviews_completed: await Interview.count({ where: done }),
      avg_interview: await avg(Interview, "overall_score", done),
      jobs: await Job.count({ where: { is_active: true } }),
      skills: await Skill.count(),
      roadmaps: await LearningRoadmap.count(),
      career_batches: Number(batchRow ? batchRow.n : 0),
    };

    const dayKey = (d) => strftime(d, "%Y-%m-%d");
    const now = new Date();
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i)));
    const since = new Date(now.getTime() - 14 * 86400000);
    const regCounter = {};
    for (const u of await User.findAll({ attributes: ["created_at"], where: { created_at: { [Op.gte]: since }, role: User.ROLE_STUDENT } })) {
      regCounter[dayKey(u.created_at)] = (regCounter[dayKey(u.created_at)] || 0) + 1;
    }
    const diffCounter = {};
    for (const i of await Interview.findAll({ attributes: ["difficulty"], raw: true })) diffCounter[i.difficulty] = (diffCounter[i.difficulty] || 0) + 1;
    const buckets = [0, 0, 0, 0, 0];
    for (const a of await ResumeAnalysis.findAll({ attributes: ["overall_score"], raw: true })) buckets[Math.min(Math.floor(a.overall_score / 20), 4)] += 1;
    const charts = {
      registrations: { labels: days.map((d) => strftime(d, "%d %b")), counts: days.map((d) => regCounter[dayKey(d)] || 0) },
      difficulty: { labels: [...Interview.DIFFICULTIES], counts: Interview.DIFFICULTIES.map((d) => diffCounter[d] || 0) },
      resume_scores: { labels: ["0-19", "20-39", "40-59", "60-79", "80-100"], counts: buckets },
    };
    const recentUsers = await User.findAll({ where: studentWhere, order: [["created_at", "DESC"]], limit: 5 });
    const recentInterviews = await Interview.findAll({ order: [["started_at", "DESC"]], limit: 5, include: ["user"] });
    return res.json({
      ok: true, stats, charts,
      recent_users: recentUsers.map(serialize.userSummary),
      recent_interviews: recentInterviews.map((i) => serialize.interview(i)),
    });
  });

  // ------------------------------------------------------------------ students
  const findOr404 = async (Model, id, options) => {
    const obj = await Model.findByPk(parseInt(id, 10), options);
    if (!obj) throw new HttpError(404);
    return obj;
  };

  route("GET", "/api/admin/users", adminRequired, async (req, res) => {
    const q = str(req.query.q).trim().slice(0, 100);
    const where = { role: User.ROLE_STUDENT };
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where[Op.or] = [{ full_name: { [Op.like]: like } }, { email: { [Op.like]: like } }];
    }
    const { items, pagination } = await paginate(User, req, { where, order: [["created_at", "DESC"], ["id", "DESC"]] }, 15);
    return res.json({ ok: true, users: items.map(serialize.userSummary), pagination, q });
  });

  route("GET", "/api/admin/users/:user_id", adminRequired, async (req, res) => {
    const user = await findOr404(User, req.params.user_id, {
      include: [{ association: "skills", include: ["skill"] }, "resumes"],
    });
    const analyses = await ResumeAnalysis.findAll({ where: { user_id: user.id }, order: [["created_at", "DESC"]], limit: 10 });
    const interviews = await Interview.findAll({ where: { user_id: user.id }, order: [["started_at", "DESC"]], limit: 10 });
    // Resume files, extracted text and answer texts stay private: only scores and metadata are sent
    return res.json({
      ok: true,
      user: {
        ...serialize.userSummary(user),
        ...Object.fromEntries(["education_level", "field_of_study", "institution", "location"].map((k) => [k, user[k] || null])),
        completion: user.profile_completion(),
        skills: serialize.userSkills(user),
      },
      analyses: analyses.map((a) => ({ id: a.id, overall_score: a.overall_score, model_name: a.model_name, created_at: a.created_at })),
      interviews: interviews.map((i) => serialize.interview(i)),
    });
  });

  route("POST", "/api/admin/users/:user_id/toggle", adminRequired, async (req, res) => {
    const user = await findOr404(User, req.params.user_id);
    if (user.id === req.user.id || user.is_admin) throw new HttpError(403, "Administrator accounts cannot be deactivated here.");
    user.is_active_account = !user.is_active_account;
    await user.save();
    return res.json({
      ok: true, is_active_account: user.is_active_account,
      message: `${user.full_name} is now ${user.is_active_account ? "active" : "deactivated"}.`,
    });
  });

  route("DELETE", "/api/admin/users/:user_id", adminRequired, async (req, res) => {
    const user = await findOr404(User, req.params.user_id, { include: ["resumes", "generated_resumes"] });
    if (user.is_admin) throw new HttpError(403, "Administrator accounts cannot be deleted here.");
    const uploads = user.resumes.map((r) => r.stored_filename);
    const builtPdfs = user.generated_resumes.map((g) => g.pdf_filename).filter(Boolean);
    const name = user.full_name;
    await user.destroy();
    for (const f of uploads) files.deleteFile(f, config, logger);
    for (const f of builtPdfs) pdf.deleteGenerated(f, config, logger);
    return res.json({ ok: true, message: `Deleted ${name} and all of their data.` });
  });

  // ------------------------------------------------------------------ activity
  route("GET", "/api/admin/activity", adminRequired, async (req, res) => {
    if (str(req.query.tab) === "interviews") {
      const { items, pagination } = await paginate(Interview, req, { order: [["started_at", "DESC"]], include: ["user"] }, 20);
      return res.json({ ok: true, tab: "interviews", items: items.map((i) => serialize.interview(i)), pagination });
    }
    const { items, pagination } = await paginate(ResumeAnalysis, req, { order: [["created_at", "DESC"]], include: ["user", "resume"] }, 20);
    return res.json({
      ok: true, tab: "resumes", pagination,
      items: items.map((a) => ({
        id: a.id, user_id: a.user_id, user_name: a.user.full_name, overall_score: a.overall_score,
        file_type: a.resume ? a.resume.file_type : null, created_at: a.created_at,
      })),
    });
  });

  // ------------------------------------------------------------------ job listings
  function splitSkills(text) {
    const seen = new Set(), out = [];
    for (let s of String(text || "").split(",")) {
      s = s.trim();
      if (s && !seen.has(normalize(s))) { seen.add(normalize(s)); out.push(s); }
    }
    return out.slice(0, 20);
  }

  async function applyJobSkills(job, form, transaction) {
    await JobSkill.destroy({ where: { job_id: job.id }, transaction });
    const added = new Set();
    for (const [importance, field] of [["required", form.required_skills], ["preferred", form.preferred_skills]]) {
      for (const name of splitSkills(field.data)) {
        const skill = await getOrCreateSkill(models, name, "Other", { transaction });
        if (skill && !added.has(skill.id)) {
          await JobSkill.create({ job_id: job.id, skill_id: skill.id, importance }, { transaction });
          added.add(skill.id);
        }
      }
    }
  }
  const jobFields = (form) => {
    const o = {};
    form.populate_obj(o);
    delete o.required_skills; delete o.preferred_skills;
    return o;
  };
  const jobOptions = () => ({ job_types: Job.JOB_TYPES, levels: Job.LEVELS });

  route("GET", "/api/admin/jobs", adminRequired, async (req, res) => {
    const jobs = await Job.findAll({ order: [["created_at", "DESC"]], include: [{ association: "skills", include: ["skill"] }] });
    return res.json({ ok: true, jobs: jobs.map(serialize.job), ...jobOptions() });
  });

  route("GET", "/api/admin/jobs/:job_id", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id, { include: [{ association: "skills", include: ["skill"] }] });
    const names = (imp) => job.skills.filter((js) => js.importance === imp).map((js) => js.skill.name).join(", ");
    return res.json({
      ok: true, ...jobOptions(),
      job: { ...serialize.job(job), required_skills: names("required"), preferred_skills: names("preferred") },
    });
  });

  route("POST", "/api/admin/jobs", adminRequired, async (req, res) => {
    const form = new JobForm(req).check();
    const job = await db.sequelize.transaction(async (transaction) => {
      const j = await Job.create({ created_by: req.user.id, ...jobFields(form) }, { transaction });
      await applyJobSkills(j, form, transaction);
      return j;
    });
    return res.status(201).json({ ok: true, id: job.id, message: "Job listing created." });
  });

  route("PUT", "/api/admin/jobs/:job_id", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id);
    const form = new JobForm(req).check();
    await db.sequelize.transaction(async (transaction) => {
      Object.assign(job, jobFields(form));
      await job.save({ transaction });
      await applyJobSkills(job, form, transaction);
    });
    return res.json({ ok: true, message: "Job listing updated." });
  });

  route("POST", "/api/admin/jobs/:job_id/toggle", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id);
    job.is_active = !job.is_active;
    await job.save();
    return res.json({ ok: true, is_active: job.is_active, message: `“${job.title}” is now ${job.is_active ? "visible" : "hidden"}.` });
  });

  route("DELETE", "/api/admin/jobs/:job_id", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id);
    const title = job.title;
    await job.destroy();
    return res.json({ ok: true, message: `Deleted job “${title}”.` });
  });

  // ------------------------------------------------------------------ skills & categories
  route("GET", "/api/admin/skills", adminRequired, async (req, res) => {
    const allSkills = await Skill.findAll({ order: [["category", "ASC"], ["name", "ASC"]] });
    const grouped = {};
    for (const s of allSkills) (grouped[s.category] = grouped[s.category] || []).push(serialize.skill(s));
    const usageRows = await JobSkill.findAll({ attributes: ["skill_id", [fn("COUNT", col("id")), "n"]], group: ["skill_id"], raw: true });
    return res.json({
      ok: true, grouped, categories: Object.keys(grouped).sort(), total: allSkills.length,
      usage: Object.fromEntries(usageRows.map((r) => [r.skill_id, Number(r.n)])),
    });
  });

  route("POST", "/api/admin/skills", adminRequired, async (req, res) => {
    const form = new SkillForm(req).check();
    const name = form.name.data.split(/\s+/).filter(Boolean).join(" ");
    const all = await Skill.findAll({ attributes: ["name"] });
    if (all.some((s) => normalize(s.name) === normalize(name))) {
      form.addError("name", `A skill named “${name}” already exists.`);
      throw form.failure();
    }
    await Skill.create({ name, category: form.category.data.trim() });
    return res.status(201).json({ ok: true, message: `Added skill “${name}”.` });
  });

  route("POST", "/api/admin/skills/rename-category", adminRequired, async (req, res) => {
    const form = new RenameCategoryForm(req);
    const categories = [...new Set((await Skill.findAll({ attributes: ["category"] })).map((s) => s.category))].sort();
    form.old_category.choices = categories.map((c) => [c, c]);
    form.check();
    const next = form.new_category.data.trim();
    const [count] = await Skill.update({ category: next }, { where: { category: form.old_category.data } });
    return res.json({ ok: true, message: `Moved ${count} skill(s) to category “${next}”.` });
  });

  route("PATCH", "/api/admin/skills/:skill_id", adminRequired, async (req, res) => {
    const skill = await findOr404(Skill, req.params.skill_id);
    const category = str(req.body.category).trim().slice(0, 60);
    if (!category) throw new HttpError(422, "Please enter a category.");
    skill.category = category;
    await skill.save();
    return res.json({ ok: true, message: `“${skill.name}” moved to ${category}.` });
  });

  route("DELETE", "/api/admin/skills/:skill_id", adminRequired, async (req, res) => {
    const skill = await findOr404(Skill, req.params.skill_id);
    const name = skill.name;
    await skill.destroy();
    return res.json({ ok: true, message: `Deleted skill “${name}” (removed from all jobs and profiles).` });
  });
};
