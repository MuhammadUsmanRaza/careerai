"use strict";
/**
 * Transparent, rule-based skill matching used by jobs, skill-gap and dashboard.
 *
 * Matching algorithm (shown to users on the Jobs page):
 *   - Every job skill has a weight: required = 2, preferred = 1.
 *   - match % = (sum of weights of job skills the user has) / (sum of all job skill weights) x 100
 *   - Skill names are compared case-insensitively after normalising common aliases
 *     (e.g. "JS" -> "javascript", "ML" -> "machine learning").
 */
const WEIGHTS = { required: 2, preferred: 1 };

const ALIASES = {
  js: "javascript", es6: "javascript", ts: "typescript",
  py: "python", python3: "python",
  html5: "html", css3: "css",
  reactjs: "react", "react.js": "react", node: "node.js", nodejs: "node.js",
  ml: "machine learning", dl: "deep learning", sklearn: "scikit-learn",
  postgres: "postgresql", rest: "rest apis", "rest api": "rest apis", "restful apis": "rest apis",
  oop: "oop", "object oriented programming": "oop", "object-oriented programming": "oop",
  dsa: "data structures", "ci/cd pipelines": "ci/cd", "unit testing": "software testing",
  testing: "software testing", "ms excel": "excel", "microsoft excel": "excel",
  powerbi: "power bi", "aws cloud": "aws", "amazon web services": "aws",
  ui: "ui design", ux: "ux research", github: "git",
};

/** Case- and accent-insensitive key (mirrors MySQL utf8mb4_unicode_ci), with aliases applied. */
function normalize(name) {
  let key = String(name || "").toLowerCase().replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "");
  key = key.split(/\s+/).filter(Boolean).join(" ");
  return ALIASES[key] || key;
}

function userSkillSet(user) {
  return new Set((user.skills || []).map((us) => normalize(us.skill.name)));
}

/** Match details for one job given a set of normalised user skills. */
function matchJob(userSkills, job) {
  const matched = [], missing = [];
  let total = 0, got = 0;
  const sorted = [...(job.skills || [])].sort((a, b) =>
    (a.importance !== "required") - (b.importance !== "required") || (a.skill.name < b.skill.name ? -1 : a.skill.name > b.skill.name ? 1 : 0));
  for (const js of sorted) {
    const weight = WEIGHTS[js.importance] || 1;
    total += weight;
    const entry = { name: js.skill.name, importance: js.importance };
    if (userSkills.has(normalize(js.skill.name))) { got += weight; matched.push(entry); } else missing.push(entry);
  }
  const percent = total ? Math.round((100 * got) / total) : 0;
  return { job, percent, matched, missing };
}

function rankJobs(user, jobs, limit = null) {
  const skills = userSkillSet(user);
  // stable sort: equal scores keep the query order (newest first)
  const results = jobs.map((j) => matchJob(skills, j)).sort((a, b) => b.percent - a.percent);
  return limit ? results.slice(0, limit) : results;
}

function compareSkillLists(userSkills, required) {
  const have = required.filter((s) => userSkills.has(normalize(s)));
  const missing = required.filter((s) => !userSkills.has(normalize(s)));
  const percent = required.length ? Math.round((100 * have.length) / required.length) : 0;
  return { have, missing, percent };
}

/** A genuine web-search link for a resource name (used when it is not in our catalogue). */
function searchLink(text) {
  return `https://www.google.com/search?q=${encodeURIComponent(text).replace(/%20/g, "+")}`;
}

/** Verified resources from the learning_resources table for a skill name. */
async function catalogResources(models, skillName, limit = 3, cache = null) {
  if (!skillName) return [];
  let index = cache && cache.skillIndex;
  if (!index) {
    index = new Map();
    for (const s of await models.Skill.findAll({ attributes: ["id", "name"] })) {
      const k = normalize(s.name);
      if (!index.has(k)) index.set(k, []);
      index.get(k).push(s.id);
    }
    if (cache) cache.skillIndex = index;
  }
  const ids = index.get(normalize(skillName));
  if (!ids) return [];
  const rows = await models.LearningResource.findAll({ where: { skill_id: ids }, limit, order: [["id", "ASC"]] });
  return rows.map((r) => ({ title: r.title, url: r.url, provider: r.provider, verified: true }));
}

/** Verified catalogue links first, then AI suggestions as clearly-marked search links. */
async function buildResources(models, skillName, aiSuggestions, cache = null) {
  const resources = await catalogResources(models, skillName, 3, cache);
  const known = new Set(resources.map((r) => r.title.toLowerCase()));
  for (const name of aiSuggestions || []) {
    if (!known.has(name.toLowerCase())) resources.push({ title: name, url: searchLink(name), provider: "Web search", verified: false });
  }
  return resources.slice(0, 5);
}

/** Find a skill by (normalised) name or create it. */
async function getOrCreateSkill(models, name, category = "Other", options = {}) {
  const clean = String(name || "").trim().split(/\s+/).filter(Boolean).join(" ").slice(0, 80);
  if (!clean) return null;
  const target = normalize(clean);
  for (const skill of await models.Skill.findAll(options)) {
    if (normalize(skill.name) === target) return skill;
  }
  return models.Skill.create({ name: clean, category }, options);
}

module.exports = {
  WEIGHTS, ALIASES, normalize, userSkillSet, matchJob, rankJobs, compareSkillLists, searchLink,
  catalogResources, buildResources, getOrCreateSkill,
};
