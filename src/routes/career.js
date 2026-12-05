"use strict";
/** AI Career Guidance and Personalised Learning Roadmaps. */
const crypto = require("crypto");
const { render, redirect, studentRequired, getOwnedOr404 } = require("../lib/router");
const { HttpError, wantsJson } = require("../lib/http");
const { CareerProfileForm, EmptyForm, RoadmapForm } = require("../forms");
const { buildResources, compareSkillLists, searchLink, userSkillSet } = require("../services/recommendation");

module.exports = function careerRoutes({ router, models, db, ai }) {
  const { route, urlFor } = router;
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

  async function decorate(recs, user) {
    const skills = userSkillSet(user);
    const cache = new Map();
    const out = [];
    for (const rec of recs) {
      const gap = compareSkillLists(skills, rec.required_skills || []);
      const resources = [];
      for (const name of gap.missing.slice(0, 2)) resources.push(...(await buildResources(models, name, [], cache)).slice(0, 1));
      for (const name of rec.suggested_resources || []) resources.push({ title: name, url: searchLink(name), provider: "Web search", verified: false });
      out.push({ rec, gap, resources: resources.slice(0, 5) });
    }
    return out;
  }

  route(["GET", "POST"], "/career/", "career.guidance", studentRequired, async (req, res) => {
    const user = req.user;
    const form = new CareerProfileForm(req, { obj: user });
    if (form.validate_on_submit()) {
      form.populate_obj(user);
      await user.save();
      let careers;
      try {
        careers = await ai.recommendCareers(await profileForAi(user), user.id);
      } catch (e) {
        if (!(e instanceof ai.AIServiceError)) throw e;
        req.flash(`Could not generate recommendations: ${e.message}`, "danger");
        return redirect(res, urlFor("career.guidance"));
      }
      const batch = crypto.randomUUID().replace(/-/g, "");
      await CareerRecommendation.bulkCreate(careers.map((c) => ({
        user_id: user.id, batch_id: batch, career_title: c.title, match_score: c.match_score, reason: c.reason,
        required_skills: c.required_skills, skills_to_develop: c.skills_to_develop, suggested_resources: c.resources, outlook: c.outlook,
      })));
      req.flash("Your personalised career recommendations are ready.", "success");
      return redirect(res, urlFor("career.guidance"));
    }
    const latest = await CareerRecommendation.findOne({ where: { user_id: user.id }, order: [["created_at", "DESC"], ["id", "DESC"]] });
    const recs = latest ? await CareerRecommendation.findAll({
      where: { user_id: user.id, batch_id: latest.batch_id }, order: [["match_score", "DESC"]],
    }) : [];
    return render(req, res, "career/guidance.html", {
      form, items: await decorate(recs, user), generated_at: latest ? latest.created_at : null, skill_count: user.skills.length,
    });
  });

  // ------------------------------------------------------------------ learning roadmaps
  const myRoadmaps = (req) => LearningRoadmap.findAll({
    where: { user_id: req.user.id }, order: [["created_at", "DESC"]], include: ["items"],
  });

  route(["GET", "POST"], "/career/roadmaps", "career.roadmaps", studentRequired, async (req, res) => {
    const form = new RoadmapForm(req);
    if (req.method === "GET") {
      const q = (k, n) => (typeof req.query[k] === "string" ? req.query[k].slice(0, n) : "") || null;
      form.target_role.data = q("role", 120);
      form.missing_skills.data = q("skills", 600);
    }
    const page = async () => render(req, res, "career/roadmaps.html", { form, roadmaps: await myRoadmaps(req), delete_form: new EmptyForm(req) });
    if (form.validate_on_submit()) {
      const missing = (form.missing_skills.data || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 15);
      const target = form.target_role.data.trim();
      let plan;
      try {
        plan = await ai.generateRoadmap(target, req.user.skill_names(), missing, form.hours_per_week.data, req.user.id);
      } catch (e) {
        if (!(e instanceof ai.AIServiceError)) throw e;
        req.flash(`Could not generate the roadmap: ${e.message}`, "danger");
        return page();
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
      req.flash("Your learning roadmap is ready.", "success");
      return redirect(res, urlFor("career.roadmap_view", { roadmap_id: roadmap.id }));
    }
    return page();
  });

  route("GET", "/career/roadmaps/:roadmap_id", "career.roadmap_view", studentRequired, async (req, res) => {
    const roadmap = await getOwnedOr404(LearningRoadmap, req.params.roadmap_id, req, { include: ["items"] });
    roadmap.items.sort((a, b) => a.position - b.position);
    const stages = {};
    for (const s of RoadmapItem.STAGES) stages[s] = roadmap.items.filter((i) => i.stage === s);
    return render(req, res, "career/roadmap_view.html", { roadmap, stages, delete_form: new EmptyForm(req) });
  });

  route("POST", "/career/roadmaps/items/:item_id/toggle", "career.toggle_item", studentRequired, async (req, res) => {
    const item = await RoadmapItem.findByPk(parseInt(req.params.item_id, 10), { include: [{ association: "roadmap", include: ["items"] }] });
    if (!item || item.roadmap.user_id !== req.user.id) throw new HttpError(404);
    item.is_completed = !item.is_completed;
    item.completed_at = item.is_completed ? new Date() : null;
    await item.save();
    if (wantsJson(req)) {
      const sibling = item.roadmap.items.find((i) => i.id === item.id);
      if (sibling) { sibling.is_completed = item.is_completed; sibling.completed_at = item.completed_at; }
      return res.json({ ok: true, completed: item.is_completed, progress: item.roadmap.progress });
    }
    return redirect(res, urlFor("career.roadmap_view", { roadmap_id: item.roadmap_id }));
  });

  route("POST", "/career/roadmaps/:roadmap_id/delete", "career.roadmap_delete", studentRequired, async (req, res) => {
    const roadmap = await getOwnedOr404(LearningRoadmap, req.params.roadmap_id, req);
    await roadmap.destroy();
    req.flash("Roadmap deleted.", "info");
    return redirect(res, urlFor("career.roadmaps"));
  });
};
