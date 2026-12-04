"use strict";
/**
 * Sequelize models for CareerAI (database: careerai_db).
 *
 * Required tables:
 *   users, resumes, resume_analyses, skills, user_skills, jobs, job_skills,
 *   interviews, interview_questions, interview_answers,
 *   career_recommendations, learning_resources
 * Additional tables (learning roadmaps): learning_roadmaps, roadmap_items
 * Resume Builder tables: resume_templates, generated_resumes, resume_sections
 *
 * Column and table names are identical to the documented schema (database/careerai.sql).
 */
const crypto = require("crypto");
const { Sequelize, DataTypes, Op } = require("sequelize");
const { hashPassword, checkPassword } = require("./lib/passwords");

const utcnow = () => new Date();

/** JSON column that also works on MariaDB (which returns JSON columns as text). */
function jsonColumn(name, extra = {}) {
  return {
    type: DataTypes.JSON,
    get() {
      const v = this.getDataValue(name);
      if (typeof v === "string") {
        try { return JSON.parse(v); } catch { return null; }
      }
      return v === undefined ? null : v;
    },
    ...extra,
  };
}

const timestamps = () => ({
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
});

function initModels(sequelize) {
  const opts = (tableName, extra = {}) => ({
    tableName, timestamps: false, underscored: true, freezeTableName: true,
    hooks: { beforeUpdate: (inst) => { if ("updated_at" in inst.rawAttributes) inst.updated_at = utcnow(); } },
    ...extra,
  });
  const fk = (model, onDelete = "CASCADE", allowNull = false) => ({
    type: DataTypes.INTEGER, allowNull, references: { model, key: "id" }, onDelete,
  });

  // ------------------------------------------------------------------ Users & skills
  const User = sequelize.define("User", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    full_name: { type: DataTypes.STRING(120), allowNull: false },
    email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    role: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "student" },
    is_active_account: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    phone: DataTypes.STRING(30),
    location: DataTypes.STRING(120),
    headline: DataTypes.STRING(160),
    bio: DataTypes.TEXT,
    education_level: DataTypes.STRING(60),
    institution: DataTypes.STRING(160),
    field_of_study: DataTypes.STRING(120),
    graduation_year: DataTypes.INTEGER,
    interests: DataTypes.TEXT,
    career_goal: DataTypes.STRING(255),
    linkedin_url: DataTypes.STRING(255),
    github_url: DataTypes.STRING(255),
    last_login_at: DataTypes.DATE,
    ...timestamps(),
  }, opts("users", { indexes: [{ fields: ["role"] }] }));
  User.ROLE_STUDENT = "student";
  User.ROLE_ADMIN = "admin";
  Object.assign(User.prototype, {
    set_password(password) { this.password_hash = hashPassword(password); },
    check_password(password) { return checkPassword(this.password_hash, password); },
    skill_names() { return (this.skills || []).map((us) => us.skill.name); },
    /** Percentage of profile fields the student has filled in. */
    profile_completion() {
      const resumeCount = this.resumes ? this.resumes.length : (this._resume_count || 0);
      const checks = [
        this.full_name, this.phone, this.location, this.headline, this.bio, this.education_level,
        this.institution, this.field_of_study, this.graduation_year, this.interests, this.career_goal,
        (this.skills || []).length >= 3, resumeCount > 0,
      ].map(Boolean);
      return Math.round((100 * checks.filter(Boolean).length) / checks.length);
    },
  });
  Object.defineProperties(User.prototype, {
    /** Short digest of the password hash; a password change signs out every other session. */
    session_fingerprint: { get() { return crypto.createHash("sha256").update(this.password_hash || "").digest("hex").slice(0, 16); } },
    is_admin: { get() { return this.role === "admin"; } },
    is_active: { get() { return Boolean(this.is_active_account); } },
    first_name: { get() { return (this.full_name || "").split(" ")[0]; } },
    initials: {
      get() {
        const parts = (this.full_name || "?").split(/\s+/).filter(Boolean);
        return parts.slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
      },
    },
  });

  const Skill = sequelize.define("Skill", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    category: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "Other" },
    ...timestamps(),
  }, opts("skills", { indexes: [{ fields: ["category"] }] }));

  const UserSkill = sequelize.define("UserSkill", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: fk("users"),
    skill_id: fk("skills"),
    proficiency: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "beginner" },
    source: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "manual" },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("user_skills", { indexes: [{ unique: true, fields: ["user_id", "skill_id"], name: "uq_user_skill" }] }));
  UserSkill.LEVELS = ["beginner", "intermediate", "advanced"];

  // ------------------------------------------------------------------ Resumes
  const Resume = sequelize.define("Resume", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: fk("users"),
    original_filename: { type: DataTypes.STRING(255), allowNull: false },
    stored_filename: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    file_type: { type: DataTypes.STRING(10), allowNull: false },
    file_size: { type: DataTypes.INTEGER, allowNull: false },
    extracted_text: DataTypes.TEXT("long"),
    word_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    target_role: DataTypes.STRING(120),
    uploaded_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("resumes", { indexes: [{ fields: ["uploaded_at"] }] }));
  Object.defineProperty(Resume.prototype, "latest_analysis", {
    get() { return this.analyses && this.analyses.length ? this.analyses[0] : null; },
  });

  const ResumeAnalysis = sequelize.define("ResumeAnalysis", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    resume_id: fk("resumes"),
    user_id: fk("users"),
    overall_score: { type: DataTypes.INTEGER, allowNull: false },
    summary: DataTypes.TEXT,
    section_scores: jsonColumn("section_scores"),
    strengths: jsonColumn("strengths"),
    weaknesses: jsonColumn("weaknesses"),
    missing_skills: jsonColumn("missing_skills"),
    improvements: jsonColumn("improvements"),
    recommended_roles: jsonColumn("recommended_roles"),
    detected_skills: jsonColumn("detected_skills"),
    model_name: DataTypes.STRING(60),
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("resume_analyses", { indexes: [{ fields: ["created_at"] }] }));

  // ------------------------------------------------------------------ Jobs
  const Job = sequelize.define("Job", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(150), allowNull: false },
    company: { type: DataTypes.STRING(150), allowNull: false },
    location: { type: DataTypes.STRING(120), allowNull: false },
    job_type: { type: DataTypes.STRING(30), allowNull: false },
    experience_level: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "Entry" },
    salary_range: DataTypes.STRING(80),
    description: { type: DataTypes.TEXT, allowNull: false },
    apply_url: DataTypes.STRING(500),
    is_sample: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    created_by: fk("users", "SET NULL", true),
    ...timestamps(),
  }, opts("jobs", { indexes: [{ fields: ["title"] }, { fields: ["location"] }, { fields: ["job_type"] }, { fields: ["is_active"] }] }));
  Job.JOB_TYPES = ["Full-time", "Part-time", "Internship", "Contract", "Remote"];
  Job.LEVELS = ["Entry", "Junior", "Mid", "Senior"];
  Job.prototype.required_skill_names = function () { return (this.skills || []).map((js) => js.skill.name); };

  const JobSkill = sequelize.define("JobSkill", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    job_id: fk("jobs"),
    skill_id: fk("skills"),
    importance: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "required" },
  }, opts("job_skills", { indexes: [{ unique: true, fields: ["job_id", "skill_id"], name: "uq_job_skill" }] }));

  // ------------------------------------------------------------------ Mock interviews
  const Interview = sequelize.define("Interview", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: fk("users"),
    job_role: { type: DataTypes.STRING(120), allowNull: false },
    difficulty: { type: DataTypes.STRING(10), allowNull: false },
    total_questions: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "in_progress" },
    overall_score: DataTypes.INTEGER,
    technical_score: DataTypes.INTEGER,
    communication_score: DataTypes.INTEGER,
    relevance_score: DataTypes.INTEGER,
    problem_solving_score: DataTypes.INTEGER,
    confidence_score: DataTypes.INTEGER,
    strengths: jsonColumn("strengths"),
    weaknesses: jsonColumn("weaknesses"),
    improvement_areas: jsonColumn("improvement_areas"),
    study_topics: jsonColumn("study_topics"),
    summary: DataTypes.TEXT,
    started_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
    completed_at: DataTypes.DATE,
  }, opts("interviews", { indexes: [{ fields: ["status"] }, { fields: ["started_at"] }] }));
  Interview.DIFFICULTIES = ["Easy", "Medium", "Hard"];
  Interview.STATUS_IN_PROGRESS = "in_progress";
  Interview.STATUS_AWAITING_REPORT = "awaiting_report";
  Interview.STATUS_COMPLETED = "completed";
  Object.defineProperties(Interview.prototype, {
    answered_count: { get() { return (this.questions || []).filter((q) => q.answer).length; } },
    current_question: { get() { return (this.questions || []).find((q) => !q.answer) || null; } },
  });

  const InterviewQuestion = sequelize.define("InterviewQuestion", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    interview_id: fk("interviews"),
    question_number: { type: DataTypes.INTEGER, allowNull: false },
    question_text: { type: DataTypes.TEXT, allowNull: false },
    question_type: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "technical" },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("interview_questions", { indexes: [{ unique: true, fields: ["interview_id", "question_number"], name: "uq_interview_qnum" }] }));

  const InterviewAnswer = sequelize.define("InterviewAnswer", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    question_id: { ...fk("interview_questions"), unique: true },
    answer_text: { type: DataTypes.TEXT, allowNull: false },
    score: { type: DataTypes.INTEGER, allowNull: false },
    technical_score: { type: DataTypes.INTEGER, allowNull: false },
    communication_score: { type: DataTypes.INTEGER, allowNull: false },
    relevance_score: { type: DataTypes.INTEGER, allowNull: false },
    problem_solving_score: { type: DataTypes.INTEGER, allowNull: false },
    confidence_score: { type: DataTypes.INTEGER, allowNull: false },
    feedback: DataTypes.TEXT,
    strengths: jsonColumn("strengths"),
    improvements: jsonColumn("improvements"),
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("interview_answers"));

  // ------------------------------------------------------------------ Career guidance & learning
  const CareerRecommendation = sequelize.define("CareerRecommendation", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: fk("users"),
    batch_id: { type: DataTypes.STRING(32), allowNull: false },
    career_title: { type: DataTypes.STRING(120), allowNull: false },
    match_score: { type: DataTypes.INTEGER, allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    required_skills: jsonColumn("required_skills"),
    skills_to_develop: jsonColumn("skills_to_develop"),
    suggested_resources: jsonColumn("suggested_resources"),
    outlook: DataTypes.TEXT,
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("career_recommendations", { indexes: [{ fields: ["batch_id"] }, { fields: ["created_at"] }] }));

  const LearningResource = sequelize.define("LearningResource", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    skill_id: fk("skills", "SET NULL", true),
    title: { type: DataTypes.STRING(200), allowNull: false },
    url: { type: DataTypes.STRING(500), allowNull: false },
    provider: { type: DataTypes.STRING(100), allowNull: false },
    resource_type: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "Course" },
    level: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "beginner" },
    is_free: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...timestamps(),
  }, opts("learning_resources"));

  const LearningRoadmap = sequelize.define("LearningRoadmap", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: fk("users"),
    target_role: { type: DataTypes.STRING(120), allowNull: false },
    summary: DataTypes.TEXT,
    total_weeks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: utcnow },
  }, opts("learning_roadmaps", { indexes: [{ fields: ["created_at"] }] }));
  Object.defineProperty(LearningRoadmap.prototype, "progress", {
    get() {
      const items = this.items || [];
      if (!items.length) return 0;
      return Math.round((100 * items.filter((i) => i.is_completed).length) / items.length);
    },
  });

  const RoadmapItem = sequelize.define("RoadmapItem", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    roadmap_id: fk("learning_roadmaps"),
    stage: { type: DataTypes.STRING(20), allowNull: false },
    position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: DataTypes.TEXT,
    skill_name: DataTypes.STRING(80),
    estimated_weeks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    resources: jsonColumn("resources"),
    is_completed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    completed_at: DataTypes.DATE,
  }, opts("roadmap_items"));
  RoadmapItem.STAGES = ["beginner", "intermediate", "advanced"];

  // ------------------------------------------------------------------ Resume Builder
  const ResumeTemplate = sequelize.define("ResumeTemplate", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    slug: { type: DataTypes.STRING(30), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(60), allowNull: false },
    description: { type: DataTypes.STRING(255), allowNull: false },
    accent_color: { type: DataTypes.STRING(7), allowNull: false, defaultValue: "#4f46e5" },
    font_family: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "Helvetica" },
    is_ats_friendly: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sort_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    ...timestamps(),
  }, opts("resume_templates"));

  const GeneratedResume = sequelize.define("GeneratedResume", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: fk("users"),
    template_id: fk("resume_templates", "RESTRICT"),
    title: { type: DataTypes.STRING(120), allowNull: false },
    target_role: DataTypes.STRING(120),
    full_name: { type: DataTypes.STRING(120), allowNull: false },
    email: DataTypes.STRING(255),
    phone: DataTypes.STRING(40),
    address: DataTypes.STRING(200),
    linkedin_url: DataTypes.STRING(255),
    portfolio_url: DataTypes.STRING(255),
    summary: DataTypes.TEXT,
    pdf_filename: { type: DataTypes.STRING(64), unique: true },
    pdf_generated_at: DataTypes.DATE(6),
    content_updated_at: { type: DataTypes.DATE(6), allowNull: false, defaultValue: utcnow },
    analysis_resume_id: fk("resumes", "SET NULL", true),
    ...timestamps(),
  }, opts("generated_resumes"));
  Object.defineProperty(GeneratedResume.prototype, "pdf_is_stale", {
    get() { return !this.pdf_generated_at || this.content_updated_at > this.pdf_generated_at; },
  });
  GeneratedResume.prototype.entries = function (type) { return (this.sections || []).filter((s) => s.section_type === type); };

  const ResumeSection = sequelize.define("ResumeSection", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    generated_resume_id: fk("generated_resumes"),
    section_type: { type: DataTypes.STRING(20), allowNull: false },
    position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    data: jsonColumn("data", { allowNull: false }),
  }, opts("resume_sections", { indexes: [{ fields: ["generated_resume_id", "section_type", "position"], name: "ix_resume_sections_order" }] }));
  ResumeSection.TYPES = ["education", "experience", "skill", "project", "certification"];

  // ------------------------------------------------------------------ Associations
  const cascade = { onDelete: "CASCADE", hooks: true };
  User.hasMany(UserSkill, { as: "skills", foreignKey: "user_id", ...cascade });
  UserSkill.belongsTo(User, { as: "user", foreignKey: "user_id" });
  UserSkill.belongsTo(Skill, { as: "skill", foreignKey: "skill_id" });
  Skill.hasMany(UserSkill, { foreignKey: "skill_id", ...cascade });
  Skill.hasMany(JobSkill, { foreignKey: "skill_id", ...cascade });
  Skill.hasMany(LearningResource, { foreignKey: "skill_id", onDelete: "SET NULL" });

  User.hasMany(Resume, { as: "resumes", foreignKey: "user_id", ...cascade });
  Resume.belongsTo(User, { as: "user", foreignKey: "user_id" });
  Resume.hasMany(ResumeAnalysis, { as: "analyses", foreignKey: "resume_id", ...cascade });
  ResumeAnalysis.belongsTo(Resume, { as: "resume", foreignKey: "resume_id" });
  ResumeAnalysis.belongsTo(User, { as: "user", foreignKey: "user_id" });
  User.hasMany(ResumeAnalysis, { foreignKey: "user_id", ...cascade });

  Job.hasMany(JobSkill, { as: "skills", foreignKey: "job_id", ...cascade });
  JobSkill.belongsTo(Job, { as: "job", foreignKey: "job_id" });
  JobSkill.belongsTo(Skill, { as: "skill", foreignKey: "skill_id" });
  User.hasMany(Job, { foreignKey: "created_by", onDelete: "SET NULL" });

  User.hasMany(Interview, { as: "interviews", foreignKey: "user_id", ...cascade });
  Interview.belongsTo(User, { as: "user", foreignKey: "user_id" });
  Interview.hasMany(InterviewQuestion, { as: "questions", foreignKey: "interview_id", ...cascade });
  InterviewQuestion.belongsTo(Interview, { as: "interview", foreignKey: "interview_id" });
  InterviewQuestion.hasOne(InterviewAnswer, { as: "answer", foreignKey: "question_id", ...cascade });
  InterviewAnswer.belongsTo(InterviewQuestion, { as: "question", foreignKey: "question_id" });

  User.hasMany(CareerRecommendation, { as: "career_recommendations", foreignKey: "user_id", ...cascade });
  LearningResource.belongsTo(Skill, { as: "skill", foreignKey: "skill_id" });
  User.hasMany(LearningRoadmap, { as: "roadmaps", foreignKey: "user_id", ...cascade });
  LearningRoadmap.belongsTo(User, { as: "user", foreignKey: "user_id" });
  LearningRoadmap.hasMany(RoadmapItem, { as: "items", foreignKey: "roadmap_id", ...cascade });
  RoadmapItem.belongsTo(LearningRoadmap, { as: "roadmap", foreignKey: "roadmap_id" });

  User.hasMany(GeneratedResume, { as: "generated_resumes", foreignKey: "user_id", ...cascade });
  GeneratedResume.belongsTo(User, { as: "user", foreignKey: "user_id" });
  GeneratedResume.belongsTo(ResumeTemplate, { as: "template", foreignKey: "template_id" });
  GeneratedResume.belongsTo(Resume, { as: "analysis_resume", foreignKey: "analysis_resume_id" });
  Resume.hasMany(GeneratedResume, { foreignKey: "analysis_resume_id", onDelete: "SET NULL" });
  GeneratedResume.hasMany(ResumeSection, { as: "sections", foreignKey: "generated_resume_id", ...cascade });
  ResumeSection.belongsTo(GeneratedResume, { as: "resume", foreignKey: "generated_resume_id" });

  return {
    User, Skill, UserSkill, Resume, ResumeAnalysis, Job, JobSkill, Interview, InterviewQuestion,
    InterviewAnswer, CareerRecommendation, LearningResource, LearningRoadmap, RoadmapItem,
    ResumeTemplate, GeneratedResume, ResumeSection,
  };
}

/** Create the Sequelize connection and models for a configuration. */
function createDb(config) {
  const c = config.DB;
  const sequelize = c.dialect === "sqlite"
    ? new Sequelize({ dialect: "sqlite", storage: c.storage, logging: false })
    : new Sequelize(c.database, c.username, c.password, {
      dialect: "mysql", host: c.host, port: c.port, logging: false, timezone: "+00:00",
      dialectOptions: { charset: "utf8mb4", dateStrings: false, supportBigNumbers: true },
      define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
      pool: { max: 10, min: 0, idle: 10000, acquire: 30000 },
    });
  if (c.dialect === "sqlite") {
    // SQLite ignores ON DELETE CASCADE unless foreign keys are switched on
    sequelize.addHook("afterConnect", (conn) => new Promise((res) => conn.run("PRAGMA foreign_keys=ON", () => res())));
  }
  const models = initModels(sequelize);
  return { sequelize, models, Op };
}

module.exports = { createDb, utcnow, Op };
