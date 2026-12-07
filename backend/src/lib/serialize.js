"use strict";
/**
 * JSON serialisers: turn Sequelize instances into the plain objects the React app receives.
 * Only the fields the client needs are sent (never password hashes, stored file names or
 * extracted resume text).
 */

const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k] ?? null]));

/** Skills on a student profile (requires user.skills with .skill loaded). */
const userSkills = (user) => (user.skills || []).map((us) => ({
  id: us.id, skill_id: us.skill_id, name: us.skill.name, category: us.skill.category, proficiency: us.proficiency, source: us.source,
}));

const PROFILE_FIELDS = ["full_name", "headline", "phone", "location", "bio", "education_level", "institution", "field_of_study",
  "graduation_year", "interests", "career_goal", "linkedin_url", "github_url"];

function userSummary(u) {
  return {
    ...pick(u, ["id", "full_name", "email", "role", "headline", "is_active_account", "created_at", "last_login_at"]),
    first_name: u.first_name, initials: u.initials, is_admin: u.is_admin,
  };
}

/** The logged-in user, as kept by the React app's auth context. */
function currentUser(u) {
  if (!u) return null;
  return { ...userSummary(u), skills: userSkills(u) };
}

function profile(u) {
  return { ...pick(u, ["email", ...PROFILE_FIELDS]), completion: u.profile_completion(), skills: userSkills(u) };
}

const ANALYSIS_FIELDS = ["id", "resume_id", "overall_score", "summary", "section_scores", "strengths", "weaknesses",
  "missing_skills", "improvements", "recommended_roles", "detected_skills", "model_name", "created_at"];
const analysis = (a) => (a ? pick(a, ANALYSIS_FIELDS) : null);

function resume(r) {
  const latest = r.analyses ? r.latest_analysis : null;
  return {
    ...pick(r, ["id", "original_filename", "file_type", "file_size", "word_count", "target_role", "uploaded_at"]),
    latest_score: latest ? latest.overall_score : null,
  };
}

const ANSWER_FIELDS = ["id", "answer_text", "score", "technical_score", "communication_score", "relevance_score",
  "problem_solving_score", "confidence_score", "feedback", "strengths", "improvements"];
const answer = (a) => (a ? pick(a, ANSWER_FIELDS) : null);

const INTERVIEW_FIELDS = ["id", "job_role", "difficulty", "total_questions", "status", "overall_score", "technical_score",
  "communication_score", "relevance_score", "problem_solving_score", "confidence_score", "strengths", "weaknesses",
  "improvement_areas", "study_topics", "summary", "started_at", "completed_at"];

/** An interview; questions (with answers) are included when they were loaded. */
function interview(i, { withQuestions = false } = {}) {
  const out = { ...pick(i, INTERVIEW_FIELDS), answered_count: i.answered_count };
  if (i.user) out.user = { id: i.user.id, full_name: i.user.full_name };
  if (withQuestions) {
    out.questions = (i.questions || []).map((q) => ({
      ...pick(q, ["id", "question_number", "question_text", "question_type"]), answer: answer(q.answer),
    }));
  }
  return out;
}

const JOB_FIELDS = ["id", "title", "company", "location", "job_type", "experience_level", "salary_range", "description",
  "apply_url", "is_sample", "is_active", "created_at"];
function job(j) {
  const out = pick(j, JOB_FIELDS);
  if (j.skills) out.skills = j.skills.map((js) => ({ name: js.skill.name, importance: js.importance }));
  return out;
}

/** Result of recommendation.matchJob(): {job, percent, matched, missing}. */
const match = (m) => ({ job: job(m.job), percent: m.percent, matched: m.matched, missing: m.missing });

const roadmapItem = (it) => pick(it, ["id", "stage", "position", "title", "description", "skill_name", "estimated_weeks",
  "resources", "is_completed", "completed_at"]);

function roadmap(rm, { withItems = false } = {}) {
  const out = {
    ...pick(rm, ["id", "target_role", "summary", "total_weeks", "created_at"]),
    progress: rm.progress, item_count: (rm.items || []).length,
  };
  if (withItems) out.items = [...(rm.items || [])].sort((a, b) => a.position - b.position).map(roadmapItem);
  return out;
}

const careerRecommendation = (c) => pick(c, ["id", "career_title", "match_score", "reason", "required_skills",
  "skills_to_develop", "suggested_resources", "outlook", "created_at"]);

const template = (t) => pick(t, ["id", "slug", "name", "description", "accent_color", "font_family", "is_ats_friendly"]);

/** A built resume card (Resume Builder index). */
function builtResume(g) {
  const latest = g.analysis_resume ? g.analysis_resume.latest_analysis : null;
  return {
    ...pick(g, ["id", "title", "target_role", "full_name", "updated_at", "analysis_resume_id"]),
    template: g.template ? template(g.template) : null,
    entry_count: (g.sections || []).length,
    has_pdf: Boolean(g.pdf_filename),
    pdf_is_stale: g.pdf_is_stale,
    latest_score: latest ? latest.overall_score : null,
  };
}

const skill = (s) => pick(s, ["id", "name", "category"]);

module.exports = {
  PROFILE_FIELDS, userSkills, userSummary, currentUser, profile, analysis, resume, answer, interview, job, match,
  roadmap, roadmapItem, careerRecommendation, template, builtResume, skill,
};
