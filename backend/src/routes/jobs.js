"use strict";
/** Smart Job Recommendations and Skill Gap Analyzer API. */
const { studentRequired } = require("../lib/router");
const { HttpError, toInt, str } = require("../lib/http");
const { WEIGHTS, buildResources, matchJob, rankJobs, userSkillSet } = require("../services/recommendation");
const serialize = require("../lib/serialize");

/** Escape LIKE wildcards so user text is matched literally. */
const likeText = (s) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

module.exports = function jobRoutes({ router, models, db }) {
  const { route } = router;
  const { Job } = models;
  const { Op } = db;
  const withSkills = [{ association: "skills", include: ["skill"] }];

  route("GET", "/api/jobs", studentRequired, async (req, res) => {
    const q = str(req.query.q).trim().slice(0, 100);
    const location = str(req.query.location).trim().slice(0, 100);
    const jobType = str(req.query.type).trim();
    const sort = str(req.query.sort) || "match";

    const where = { is_active: true };
    if (q) where.title = { [Op.like]: likeText(q) };  // parameterised by Sequelize
    if (location) where.location = { [Op.like]: likeText(location) };
    if (Job.JOB_TYPES.includes(jobType)) where.job_type = jobType;

    const jobs = await Job.findAll({ where, include: withSkills, order: [["created_at", "DESC"], ["id", "ASC"]] });
    const results = rankJobs(req.user, jobs);
    if (sort === "newest") results.sort((a, b) => b.job.created_at - a.job.created_at);

    const locRows = await Job.findAll({ attributes: ["location"], where: { is_active: true }, group: ["location"], raw: true });
    const locations = [...new Set(locRows.map((r) => r.location).filter((l) => l !== null))].sort();
    return res.json({
      ok: true, results: results.map(serialize.match), job_types: Job.JOB_TYPES, locations,
      has_skills: req.user.skills.length > 0, weights: WEIGHTS,
    });
  });

  route("GET", "/api/jobs/skill-gap", studentRequired, async (req, res) => {
    const jobs = await Job.findAll({ where: { is_active: true }, include: withSkills, order: [["title", "ASC"]] });
    const jobId = toInt(req.query.job_id);
    const selected = jobs.find((j) => j.id === jobId) || null;
    let analysis = null;
    if (selected) {
      const match = matchJob(userSkillSet(req.user), selected);
      const cache = new Map();
      const learn = [];
      for (const m of match.missing) {
        learn.push({ skill: m.name, importance: m.importance, resources: await buildResources(models, m.name, [], cache) });
      }
      analysis = { match: serialize.match(match), learn, required_missing: match.missing.filter((m) => m.importance === "required").length };
    }
    return res.json({
      ok: true,
      jobs: jobs.map((j) => ({ id: j.id, title: j.title, company: j.company })),
      selected: selected ? serialize.job(selected) : null,
      analysis,
      user_skills: serialize.userSkills(req.user),
    });
  });

  route("GET", "/api/jobs/:job_id", studentRequired, async (req, res) => {
    const job = await Job.findByPk(parseInt(req.params.job_id, 10), { include: withSkills });
    if (!job || !job.is_active) throw new HttpError(404);
    const match = matchJob(userSkillSet(req.user), job);
    return res.json({ ok: true, job: serialize.job(job), match: serialize.match(match), weights: WEIGHTS });
  });
};
