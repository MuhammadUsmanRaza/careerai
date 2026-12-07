"use strict";
/** AI Career Guidance and Personalised Learning Roadmaps API. */
const crypto = require("crypto");
const { studentRequired, getOwnedOr404 } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { CareerProfileForm, RoadmapForm, EDUCATION_LEVELS } = require("../schemas");
const { buildResources, compareSkillLists, searchLink, userSkillSet } = require("../services/recommendation");
const serialize = require("../lib/serialize");

module.exports = function careerRoutes({ router, models, db, ai }) {
  const { route } = router;
  const { CareerRecommendation, Interview, LearningRoadmap, ResumeAnalysis, RoadmapItem } = models;

  async function profileForAi(user) {
    const latest = await ResumeAnalysis.findOne({ where: { user_id: user.id }, order: [["created_at", "DESC"]] });
    const completed = await Interview.findAll({ where: { user_id: user.id, status: Interview.STATUS_COMPLETED }, order: [["id", "ASC"]] });
    return {
      "Education level": user.education_level,
      "Field of study": user.field_of_study,
      Institution: user.institution,
      "Expected graduation": user.graduation_year,
      "Skills (with proficiency)": user.skills.map((us) => `${us.skill.name} (${us.proficiency})`).join(", "),
      Interests: user.interests,
      "Career goal": user.career_goal,
      Headline: user.headline,
      About: (user.bio || "").slice(0, 600),
      "Latest resume assessment": latest ? `score ${latest.overall_score}/100 — ${latest.summary}` : null,
      "Skills detected in resume": latest ? (latest.detected_skills || []).join(", ") : null,
      "Mock interviews": completed.length
        ? completed.slice(-5).map((i) => `${i.job_role} (${i.difficulty}): ${i.overall_score}/100`).join(", ") : null,
    };
  }

  /** Recommendations plus a live skill comparison and learning links. */
  async function decorate(recs, user) {
    const skills = userSkillSet(user);
    const cache = new Map();
    const out = [];
    for (const rec of recs) {
      const gap = compareSkillLists(skills, rec.required_skills || []);
      const resources = [];
      for (const name of gap.missing.slice(0, 2)) resources.push(...(await buildResources(models, name, [], cache)).slice(0, 1));
      for (const name of rec.suggested_resources || []) resources.push({ title: name, url: searchLink(name), provider: "Web search", verified: false });
      out.push({ rec: serialize.careerRecommendation(rec), gap, resources: resources.slice(0, 5) });
    }
    return out;
  }

  const careerProfile = (user) => ({
    education_level: user.education_level || "", field_of_study: user.field_of_study || "", institution: user.institution || "",
    interests: user.interests || "", career_goal: user.career_goal || "",
  });

  route("GET", "/api/career", studentRequired, async (req, res) => {
    const user = req.user;
    const latest = await CareerRecommendation.findOne({ where: { user_id: user.id }, order: [["created_at", "DESC"], ["id", "DESC"]] });
    const recs = latest ? await CareerRecommendation.findAll({
      where: { user_id: user.id, batch_id: latest.batch_id }, order: [["match_score", "DESC"]],
    }) : [];
    return res.json({
      ok: true,
      profile: careerProfile(user),
      education_levels: EDUCATION_LEVELS,
      skills: serialize.userSkills(user),
      items: await decorate(recs, user),
      generated_at: latest ? latest.created_at : null,
    });
  });

  route("POST", "/api/career", studentRequired, async (req, res) => {
    const user = req.user;
    const form = new CareerProfileForm(req).check();
    form.populate_obj(user);
    await user.save();
    let careers;
    try {
      careers = await ai.recommendCareers(await profileForAi(user), user.id);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw new HttpError(503, `Could not generate recommendations: ${e.message}`, { retryable: e.retryable });
    }
    const batch = crypto.randomUUID().replace(/-/g, "");
    await CareerRecommendation.bulkCreate(careers.map((c) => ({
      user_id: user.id, batch_id: batch, career_title: c.title, match_score: c.match_score, reason: c.reason,
      required_skills: c.required_skills, skills_to_develop: c.skills_to_develop, suggested_resources: c.resources, outlook: c.outlook,
    })));
    return res.status(201).json({ ok: true, message: "Your personalised career recommendations are ready." });
  });

  // ------------------------------------------------------------------ learning roadmaps
  route("GET", "/api/roadmaps", studentRequired, async (req, res) => {
    const roadmaps = await LearningRoadmap.findAll({
      where: { user_id: req.user.id }, order: [["created_at", "DESC"]], include: ["items"],
    });
    return res.json({ ok: true, roadmaps: roadmaps.map((r) => serialize.roadmap(r)), skill_count: req.user.skills.length });
  });

  route("POST", "/api/roadmaps", studentRequired, async (req, res) => {
    const form = new RoadmapForm(req).check();
    const missing = (form.missing_skills.data || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 15);
    const target = form.target_role.data.trim();
    let plan;
    try {
      plan = await ai.generateRoadmap(target, req.user.skill_names(), missing, form.hours_per_week.data, req.user.id);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw new HttpError(503, `Could not generate the roadmap: ${e.message}`, { retryable: e.retryable });
    }
    const cache = new Map();
    const items = [];
    let position = 0, total = 0;
    for (const stage of RoadmapItem.STAGES) {
      for (const item of plan.stages[stage] || []) {
        position += 1;
        total += item.weeks;
        items.push({
          stage, position, title: item.title, description: item.description, skill_name: item.skill || null,
          estimated_weeks: item.weeks, resources: await buildResources(models, item.skill, item.resources, cache),
        });
      }
    }
    const roadmap = await db.sequelize.transaction(async (transaction) => {
      const rm = await LearningRoadmap.create({ user_id: req.user.id, target_role: target, summary: plan.summary, total_weeks: total }, { transaction });
      await RoadmapItem.bulkCreate(items.map((i) => ({ ...i, roadmap_id: rm.id })), { transaction });
      return rm;
    });
    return res.status(201).json({ ok: true, id: roadmap.id, message: "Your learning roadmap is ready." });
  });

  route("GET", "/api/roadmaps/:roadmap_id", studentRequired, async (req, res) => {
    const roadmap = await getOwnedOr404(LearningRoadmap, req.params.roadmap_id, req, { include: ["items"] });
    return res.json({ ok: true, roadmap: serialize.roadmap(roadmap, { withItems: true }), stages: RoadmapItem.STAGES });
  });

  route("POST", "/api/roadmaps/items/:item_id/toggle", studentRequired, async (req, res) => {
    const item = await RoadmapItem.findByPk(parseInt(req.params.item_id, 10), { include: [{ association: "roadmap", include: ["items"] }] });
    if (!item || item.roadmap.user_id !== req.user.id) throw new HttpError(404);
    item.is_completed = !item.is_completed;
    item.completed_at = item.is_completed ? new Date() : null;
    await item.save();
    const sibling = item.roadmap.items.find((i) => i.id === item.id);
    if (sibling) { sibling.is_completed = item.is_completed; sibling.completed_at = item.completed_at; }
    return res.json({ ok: true, completed: item.is_completed, progress: item.roadmap.progress });
  });

  route("DELETE", "/api/roadmaps/:roadmap_id", studentRequired, async (req, res) => {
    const roadmap = await getOwnedOr404(LearningRoadmap, req.params.roadmap_id, req);
    await roadmap.destroy();
    return res.json({ ok: true, message: "Roadmap deleted." });
  });
};
