"use strict";
/**
 * A short text summary of a student for AI prompts: education, skills, goals, latest resume
 * assessment and recent mock-interview scores. Used by career guidance and the AI assistant.
 * Resume files and interview answers themselves are never included.
 */
async function profileForAi(models, user) {
  const { ResumeAnalysis, Interview } = models;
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

module.exports = { profileForAi };
