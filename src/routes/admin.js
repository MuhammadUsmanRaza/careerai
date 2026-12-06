"use strict";
/** Admin dashboard: statistics, users, activity, jobs and skills management. */
const { fn, col } = require("sequelize");
const { render, redirect, adminRequired } = require("../lib/router");
const { HttpError, safeReferrer, toInt } = require("../lib/http");
const { strftime } = require("../lib/templating");
const { EmptyForm, JobForm, RenameCategoryForm, SkillForm } = require("../forms");
const { getOrCreateSkill, normalize } = require("../services/recommendation");
const files = require("../services/resumeFiles");
const pdf = require("../services/pdf");

/** Page of results with the same attributes as Flask-SQLAlchemy's Pagination object. */
async function paginate(Model, req, options, perPage) {
  const total = await Model.count({ where: options.where });
  let page = toInt(req.query.page) || 1;
  if (page < 1) page = 1;
  const items = await Model.findAll({ ...options, limit: perPage, offset: (page - 1) * perPage });
  const realPages = Math.ceil(total / perPage);
  return {
    items, page, total, per_page: perPage, pages: realPages,
    has_prev: page > 1, has_next: page < realPages, prev_num: page > 1 ? page - 1 : null, next_num: page < realPages ? page + 1 : null,
    /** Page numbers with null for gaps (left_edge=2, left_current=2, right_current=4, right_edge=2). */
    iter_pages() {
      const out = [];
      let last = 0;
      for (let n = 1; n <= realPages; n++) {
        if (n <= 2 || (n >= page - 2 && n < page + 5) || n > realPages - 2) {
          if (last + 1 !== n) out.push(null);
          out.push(n);
          last = n;
        }
      }
      return out;
    },
  };
}

const str = (v) => (typeof v === "string" ? v : "");

module.exports = function adminRoutes({ router, models, db, config, logger }) {
  const { route, urlFor } = router;
  const { Op } = db;
  const {
    CareerRecommendation, Interview, Job, JobSkill, LearningRoadmap, Resume, ResumeAnalysis, Skill, User,
  } = models;

  async function avg(Model, column, where = {}) {
    const row = await Model.findOne({ attributes: [[fn("AVG", col(column)), "v"]], where, raw: true });
    return row && row.v !== null && row.v !== undefined ? Math.round(Number(row.v)) : null;
  }

  route("GET", "/admin/", "admin.dashboard", adminRequired, async (req, res) => {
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
    return render(req, res, "admin/dashboard.html", { stats, charts, recent_users: recentUsers, recent_interviews: recentInterviews });
  });

  // ------------------------------------------------------------------ users
  const findOr404 = async (Model, id, options) => {
    const obj = await Model.findByPk(parseInt(id, 10), options);
    if (!obj) throw new HttpError(404);
    return obj;
  };

  route("GET", "/admin/users", "admin.users", adminRequired, async (req, res) => {
    const q = str(req.query.q).trim().slice(0, 100);
    const where = { role: User.ROLE_STUDENT };
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where[Op.or] = [{ full_name: { [Op.like]: like } }, { email: { [Op.like]: like } }];
    }
    const page = await paginate(User, req, { where, order: [["created_at", "DESC"], ["id", "DESC"]] }, 15);
    return render(req, res, "admin/users.html", { page, q, action_form: new EmptyForm(req) });
  });

  route("GET", "/admin/users/:user_id", "admin.user_detail", adminRequired, async (req, res) => {
    const user = await findOr404(User, req.params.user_id, {
      include: [{ association: "skills", include: ["skill"] }, "resumes"],
    });
    const analyses = await ResumeAnalysis.findAll({ where: { user_id: user.id }, order: [["created_at", "DESC"]], limit: 10, include: ["resume"] });
    const interviews = await Interview.findAll({ where: { user_id: user.id }, order: [["started_at", "DESC"]], limit: 10 });
    return render(req, res, "admin/user_detail.html", { user, analyses, interviews, action_form: new EmptyForm(req) });
  });

  route("POST", "/admin/users/:user_id/toggle", "admin.user_toggle", adminRequired, async (req, res) => {
    const user = await findOr404(User, req.params.user_id);
    if (user.id === req.user.id || user.is_admin) {
      req.flash("Administrator accounts cannot be deactivated here.", "warning");
    } else {
      user.is_active_account = !user.is_active_account;
      await user.save();
      req.flash(`${user.full_name} is now ${user.is_active_account ? "active" : "deactivated"}.`, "success");
    }
    return redirect(res, safeReferrer(req, urlFor("admin.users")));
  });

  route("POST", "/admin/users/:user_id/delete", "admin.user_delete", adminRequired, async (req, res) => {
    const user = await findOr404(User, req.params.user_id, { include: ["resumes", "generated_resumes"] });
    if (user.is_admin) {
      req.flash("Administrator accounts cannot be deleted here.", "warning");
      return redirect(res, urlFor("admin.users"));
    }
    const uploads = user.resumes.map((r) => r.stored_filename);
    const builtPdfs = user.generated_resumes.map((g) => g.pdf_filename).filter(Boolean);
    const name = user.full_name;
    await user.destroy();
    for (const f of uploads) files.deleteFile(f, config, logger);
    for (const f of builtPdfs) pdf.deleteGenerated(f, config, logger);
    req.flash(`Deleted ${name} and all of their data.`, "info");
    return redirect(res, urlFor("admin.users"));
  });

  // ------------------------------------------------------------------ activity
  route("GET", "/admin/activity", "admin.activity", adminRequired, async (req, res) => {
    let tab = str(req.query.tab) || "resumes";
    let page;
    if (tab === "interviews") {
      page = await paginate(Interview, req, { order: [["started_at", "DESC"]], include: ["user"] }, 20);
    } else {
      tab = "resumes";
      page = await paginate(ResumeAnalysis, req, { order: [["created_at", "DESC"]], include: ["user", "resume"] }, 20);
    }
    return render(req, res, "admin/activity.html", { tab, page });
  });

  // ------------------------------------------------------------------ jobs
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

  route("GET", "/admin/jobs", "admin.jobs", adminRequired, async (req, res) => {
    const jobs = await Job.findAll({ order: [["created_at", "DESC"]], include: [{ association: "skills", include: ["skill"] }] });
    return render(req, res, "admin/jobs.html", { jobs, action_form: new EmptyForm(req) });
  });

  route(["GET", "POST"], "/admin/jobs/new", "admin.job_new", adminRequired, async (req, res) => {
    const form = new JobForm(req);
    if (form.validate_on_submit()) {
      await db.sequelize.transaction(async (transaction) => {
        const job = await Job.create({ created_by: req.user.id, ...jobFields(form) }, { transaction });
        await applyJobSkills(job, form, transaction);
      });
      req.flash("Job listing created.", "success");
      return redirect(res, urlFor("admin.jobs"));
    }
    return render(req, res, "admin/job_form.html", { form, job: null });
  });

  route(["GET", "POST"], "/admin/jobs/:job_id/edit", "admin.job_edit", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id, { include: [{ association: "skills", include: ["skill"] }] });
    const form = new JobForm(req, { obj: job });
    if (req.method === "GET") {
      const names = (imp) => job.skills.filter((js) => js.importance === imp).map((js) => js.skill.name).join(", ");
      form.required_skills.data = names("required");
      form.preferred_skills.data = names("preferred");
    }
    if (form.validate_on_submit()) {
      await db.sequelize.transaction(async (transaction) => {
        Object.assign(job, jobFields(form));
        await job.save({ transaction });
        await applyJobSkills(job, form, transaction);
      });
      req.flash("Job listing updated.", "success");
      return redirect(res, urlFor("admin.jobs"));
    }
    return render(req, res, "admin/job_form.html", { form, job });
  });

  route("POST", "/admin/jobs/:job_id/toggle", "admin.job_toggle", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id);
    job.is_active = !job.is_active;
    await job.save();
    req.flash(`“${job.title}” is now ${job.is_active ? "visible" : "hidden"}.`, "success");
    return redirect(res, urlFor("admin.jobs"));
  });

  route("POST", "/admin/jobs/:job_id/delete", "admin.job_delete", adminRequired, async (req, res) => {
    const job = await findOr404(Job, req.params.job_id);
    const title = job.title;
    await job.destroy();
    req.flash(`Deleted job “${title}”.`, "info");
    return redirect(res, urlFor("admin.jobs"));
  });

  // ------------------------------------------------------------------ skills & categories
  route(["GET", "POST"], "/admin/skills", "admin.skills", adminRequired, async (req, res) => {
    const form = new SkillForm(req, { prefix: "new" });
    const renameForm = new RenameCategoryForm(req, { prefix: "cat" });
    const allSkills = await Skill.findAll({ order: [["category", "ASC"], ["name", "ASC"]] });
    const categories = [...new Set(allSkills.map((s) => s.category))].sort();
    renameForm.old_category.choices = categories.map((c) => [c, c]);

    if (form.submit.data && form.validate_on_submit()) {
      const name = form.name.data.split(/\s+/).filter(Boolean).join(" ");
      if (allSkills.some((s) => normalize(s.name) === normalize(name))) {
        req.flash(`A skill named “${name}” already exists.`, "warning");
      } else {
        await Skill.create({ name, category: form.category.data.trim() });
        req.flash(`Added skill “${name}”.`, "success");
      }
      return redirect(res, urlFor("admin.skills"));
    }
    if (renameForm.submit.data && renameForm.validate_on_submit()) {
      const next = renameForm.new_category.data.trim();
      const [count] = await Skill.update({ category: next }, { where: { category: renameForm.old_category.data } });
      req.flash(`Moved ${count} skill(s) to category “${next}”.`, "success");
      return redirect(res, urlFor("admin.skills"));
    }

    const grouped = {};
    for (const s of allSkills) (grouped[s.category] = grouped[s.category] || []).push(s);
    const usageRows = await JobSkill.findAll({ attributes: ["skill_id", [fn("COUNT", col("id")), "n"]], group: ["skill_id"], raw: true });
    const usage = Object.fromEntries(usageRows.map((r) => [r.skill_id, Number(r.n)]));
    return render(req, res, "admin/skills.html", {
      form, rename_form: renameForm, grouped, categories, usage, action_form: new EmptyForm(req),
    });
  });

  route("POST", "/admin/skills/:skill_id/category", "admin.skill_category", adminRequired, async (req, res) => {
    const skill = await findOr404(Skill, req.params.skill_id);
    const category = str(req.body.category).trim().slice(0, 60);
    if (category) {
      skill.category = category;
      await skill.save();
      req.flash(`“${skill.name}” moved to ${category}.`, "success");
    }
    return redirect(res, urlFor("admin.skills"));
  });

  route("POST", "/admin/skills/:skill_id/delete", "admin.skill_delete", adminRequired, async (req, res) => {
    const skill = await findOr404(Skill, req.params.skill_id);
    const name = skill.name;
    await skill.destroy();
    req.flash(`Deleted skill “${name}” (removed from all jobs and profiles).`, "info");
    return redirect(res, urlFor("admin.skills"));
  });
};
