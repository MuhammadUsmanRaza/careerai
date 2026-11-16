"""SQLAlchemy models for CareerAI (database: careerai_db).

Required tables:
    users, resumes, resume_analyses, skills, user_skills, jobs, job_skills,
    interviews, interview_questions, interview_answers,
    career_recommendations, learning_resources
Additional tables (needed to store and track learning roadmaps):
    learning_roadmaps, roadmap_items
Resume Builder tables:
    resume_templates, generated_resumes, resume_sections
"""
import hashlib
from datetime import datetime, timezone

from flask_login import UserMixin
from sqlalchemy.dialects import mysql
from werkzeug.security import check_password_hash, generate_password_hash

from extensions import db

# LONGTEXT on MySQL, plain TEXT elsewhere (e.g. SQLite in tests)
LongText = db.Text().with_variant(mysql.LONGTEXT(), "mysql")
# MySQL DATETIME rounds to whole seconds; microsecond precision where ordering of edits matters
PreciseDateTime = db.DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql")


def utcnow():
    """Naive UTC timestamp (MySQL DATETIME has no timezone)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class TimestampMixin:
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)


# ---------------------------------------------------------------------------
# Users & skills
# ---------------------------------------------------------------------------
class User(UserMixin, TimestampMixin, db.Model):
    __tablename__ = "users"

    ROLE_STUDENT = "student"
    ROLE_ADMIN = "admin"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(255), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default=ROLE_STUDENT, index=True)
    is_active_account = db.Column(db.Boolean, nullable=False, default=True)

    # Profile
    phone = db.Column(db.String(30))
    location = db.Column(db.String(120))
    headline = db.Column(db.String(160))
    bio = db.Column(db.Text)
    education_level = db.Column(db.String(60))
    institution = db.Column(db.String(160))
    field_of_study = db.Column(db.String(120))
    graduation_year = db.Column(db.Integer)
    interests = db.Column(db.Text)
    career_goal = db.Column(db.String(255))
    linkedin_url = db.Column(db.String(255))
    github_url = db.Column(db.String(255))
    last_login_at = db.Column(db.DateTime)

    skills = db.relationship("UserSkill", back_populates="user", cascade="all, delete-orphan",
                             passive_deletes=True, lazy="selectin")
    resumes = db.relationship("Resume", back_populates="user", cascade="all, delete-orphan",
                              passive_deletes=True, order_by="Resume.uploaded_at.desc()")
    interviews = db.relationship("Interview", back_populates="user", cascade="all, delete-orphan",
                                 passive_deletes=True, order_by="Interview.started_at.desc()")
    career_recommendations = db.relationship("CareerRecommendation", back_populates="user",
                                             cascade="all, delete-orphan", passive_deletes=True)
    roadmaps = db.relationship("LearningRoadmap", back_populates="user",
                               cascade="all, delete-orphan", passive_deletes=True)
    generated_resumes = db.relationship("GeneratedResume", back_populates="user",
                                        cascade="all, delete-orphan", passive_deletes=True)

    # --- auth helpers -----------------------------------------------------
    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

    @property
    def session_fingerprint(self):
        """Short digest of the password hash; changes whenever the password changes."""
        return hashlib.sha256((self.password_hash or "").encode()).hexdigest()[:16]

    def get_id(self):
        # Stored in the session and the remember-me cookie. Including the fingerprint means a password
        # change signs the account out everywhere else (old sessions/cookies no longer match).
        return f"{self.id}:{self.session_fingerprint}"

    @property
    def is_active(self):  # used by Flask-Login to refuse disabled accounts
        return bool(self.is_active_account)

    @property
    def is_admin(self):
        return self.role == self.ROLE_ADMIN

    @property
    def first_name(self):
        return (self.full_name or "").split(" ")[0]

    @property
    def initials(self):
        parts = [p for p in (self.full_name or "?").split() if p]
        return "".join(p[0] for p in parts[:2]).upper() or "?"

    def skill_names(self):
        return [us.skill.name for us in self.skills]

    def profile_completion(self):
        """Percentage of profile fields the student has filled in."""
        checks = [
            bool(self.full_name), bool(self.phone), bool(self.location), bool(self.headline),
            bool(self.bio), bool(self.education_level), bool(self.institution),
            bool(self.field_of_study), bool(self.graduation_year), bool(self.interests),
            bool(self.career_goal), len(self.skills) >= 3, len(self.resumes) > 0,
        ]
        return round(100 * sum(checks) / len(checks))

    def __repr__(self):
        return f"<User {self.email}>"


class Skill(TimestampMixin, db.Model):
    __tablename__ = "skills"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False, unique=True, index=True)
    category = db.Column(db.String(60), nullable=False, default="Other", index=True)

    def __repr__(self):
        return f"<Skill {self.name}>"


class UserSkill(db.Model):
    __tablename__ = "user_skills"
    __table_args__ = (db.UniqueConstraint("user_id", "skill_id", name="uq_user_skill"),)

    LEVELS = ("beginner", "intermediate", "advanced")

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = db.Column(db.Integer, db.ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    proficiency = db.Column(db.String(20), nullable=False, default="beginner")
    source = db.Column(db.String(20), nullable=False, default="manual")  # manual | resume
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="skills")
    skill = db.relationship("Skill", lazy="joined")


# ---------------------------------------------------------------------------
# Resumes
# ---------------------------------------------------------------------------
class Resume(db.Model):
    __tablename__ = "resumes"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    original_filename = db.Column(db.String(255), nullable=False)
    stored_filename = db.Column(db.String(64), nullable=False, unique=True)
    file_type = db.Column(db.String(10), nullable=False)
    file_size = db.Column(db.Integer, nullable=False)
    extracted_text = db.Column(LongText)
    word_count = db.Column(db.Integer, nullable=False, default=0)
    target_role = db.Column(db.String(120))
    uploaded_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)

    user = db.relationship("User", back_populates="resumes")
    analyses = db.relationship("ResumeAnalysis", back_populates="resume", cascade="all, delete-orphan",
                               passive_deletes=True, order_by="ResumeAnalysis.created_at.desc()",
                               lazy="selectin")

    @property
    def latest_analysis(self):
        return self.analyses[0] if self.analyses else None


class ResumeAnalysis(db.Model):
    __tablename__ = "resume_analyses"

    id = db.Column(db.Integer, primary_key=True)
    resume_id = db.Column(db.Integer, db.ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    overall_score = db.Column(db.Integer, nullable=False)
    summary = db.Column(db.Text)
    section_scores = db.Column(db.JSON)       # {"formatting": 80, ...}
    strengths = db.Column(db.JSON)            # [str]
    weaknesses = db.Column(db.JSON)           # [str]
    missing_skills = db.Column(db.JSON)       # [str]
    improvements = db.Column(db.JSON)         # [str]
    recommended_roles = db.Column(db.JSON)    # [{"title":..., "reason":...}]
    detected_skills = db.Column(db.JSON)      # [str]
    model_name = db.Column(db.String(60))
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)

    resume = db.relationship("Resume", back_populates="analyses")
    user = db.relationship("User")


# ---------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------
class Job(TimestampMixin, db.Model):
    __tablename__ = "jobs"

    JOB_TYPES = ("Full-time", "Part-time", "Internship", "Contract", "Remote")
    LEVELS = ("Entry", "Junior", "Mid", "Senior")

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(150), nullable=False, index=True)
    company = db.Column(db.String(150), nullable=False)
    location = db.Column(db.String(120), nullable=False, index=True)
    job_type = db.Column(db.String(30), nullable=False, index=True)
    experience_level = db.Column(db.String(30), nullable=False, default="Entry")
    salary_range = db.Column(db.String(80))
    description = db.Column(db.Text, nullable=False)
    apply_url = db.Column(db.String(500))
    is_sample = db.Column(db.Boolean, nullable=False, default=True)
    is_active = db.Column(db.Boolean, nullable=False, default=True, index=True)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))

    skills = db.relationship("JobSkill", back_populates="job", cascade="all, delete-orphan",
                             passive_deletes=True, lazy="selectin")

    def required_skill_names(self):
        return [js.skill.name for js in self.skills]


class JobSkill(db.Model):
    __tablename__ = "job_skills"
    __table_args__ = (db.UniqueConstraint("job_id", "skill_id", name="uq_job_skill"),)

    id = db.Column(db.Integer, primary_key=True)
    job_id = db.Column(db.Integer, db.ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = db.Column(db.Integer, db.ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    importance = db.Column(db.String(20), nullable=False, default="required")  # required | preferred

    job = db.relationship("Job", back_populates="skills")
    skill = db.relationship("Skill", lazy="joined")


# ---------------------------------------------------------------------------
# Mock interviews
# ---------------------------------------------------------------------------
class Interview(db.Model):
    __tablename__ = "interviews"

    DIFFICULTIES = ("Easy", "Medium", "Hard")
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_AWAITING_REPORT = "awaiting_report"
    STATUS_COMPLETED = "completed"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    job_role = db.Column(db.String(120), nullable=False)
    difficulty = db.Column(db.String(10), nullable=False)
    total_questions = db.Column(db.Integer, nullable=False, default=5)
    status = db.Column(db.String(20), nullable=False, default=STATUS_IN_PROGRESS, index=True)

    overall_score = db.Column(db.Integer)
    technical_score = db.Column(db.Integer)
    communication_score = db.Column(db.Integer)
    relevance_score = db.Column(db.Integer)
    problem_solving_score = db.Column(db.Integer)
    confidence_score = db.Column(db.Integer)

    strengths = db.Column(db.JSON)
    weaknesses = db.Column(db.JSON)
    improvement_areas = db.Column(db.JSON)
    study_topics = db.Column(db.JSON)
    summary = db.Column(db.Text)

    started_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)
    completed_at = db.Column(db.DateTime)

    user = db.relationship("User", back_populates="interviews")
    questions = db.relationship("InterviewQuestion", back_populates="interview",
                                cascade="all, delete-orphan", passive_deletes=True,
                                order_by="InterviewQuestion.question_number")

    @property
    def answered_count(self):
        return sum(1 for q in self.questions if q.answer is not None)

    @property
    def current_question(self):
        for q in self.questions:
            if q.answer is None:
                return q
        return None


class InterviewQuestion(db.Model):
    __tablename__ = "interview_questions"
    __table_args__ = (db.UniqueConstraint("interview_id", "question_number", name="uq_interview_qnum"),)

    id = db.Column(db.Integer, primary_key=True)
    interview_id = db.Column(db.Integer, db.ForeignKey("interviews.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    question_number = db.Column(db.Integer, nullable=False)
    question_text = db.Column(db.Text, nullable=False)
    question_type = db.Column(db.String(30), nullable=False, default="technical")
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    interview = db.relationship("Interview", back_populates="questions")
    answer = db.relationship("InterviewAnswer", back_populates="question", uselist=False,
                             cascade="all, delete-orphan", passive_deletes=True)


class InterviewAnswer(db.Model):
    __tablename__ = "interview_answers"

    id = db.Column(db.Integer, primary_key=True)
    question_id = db.Column(db.Integer, db.ForeignKey("interview_questions.id", ondelete="CASCADE"),
                            nullable=False, unique=True)
    answer_text = db.Column(db.Text, nullable=False)
    score = db.Column(db.Integer, nullable=False)
    technical_score = db.Column(db.Integer, nullable=False)
    communication_score = db.Column(db.Integer, nullable=False)
    relevance_score = db.Column(db.Integer, nullable=False)
    problem_solving_score = db.Column(db.Integer, nullable=False)
    confidence_score = db.Column(db.Integer, nullable=False)
    feedback = db.Column(db.Text)
    strengths = db.Column(db.JSON)
    improvements = db.Column(db.JSON)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    question = db.relationship("InterviewQuestion", back_populates="answer")


# ---------------------------------------------------------------------------
# Career guidance & learning
# ---------------------------------------------------------------------------
class CareerRecommendation(db.Model):
    __tablename__ = "career_recommendations"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    batch_id = db.Column(db.String(32), nullable=False, index=True)  # groups one AI generation
    career_title = db.Column(db.String(120), nullable=False)
    match_score = db.Column(db.Integer, nullable=False)
    reason = db.Column(db.Text, nullable=False)
    required_skills = db.Column(db.JSON)
    skills_to_develop = db.Column(db.JSON)
    suggested_resources = db.Column(db.JSON)   # [{"title", "type"}]
    outlook = db.Column(db.Text)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)

    user = db.relationship("User", back_populates="career_recommendations")


class LearningResource(TimestampMixin, db.Model):
    """Curated catalogue of genuine learning resources, optionally linked to a skill."""
    __tablename__ = "learning_resources"

    id = db.Column(db.Integer, primary_key=True)
    skill_id = db.Column(db.Integer, db.ForeignKey("skills.id", ondelete="SET NULL"), index=True)
    title = db.Column(db.String(200), nullable=False)
    url = db.Column(db.String(500), nullable=False)
    provider = db.Column(db.String(100), nullable=False)
    resource_type = db.Column(db.String(30), nullable=False, default="Course")  # Course | Docs | Tutorial | Book
    level = db.Column(db.String(20), nullable=False, default="beginner")
    is_free = db.Column(db.Boolean, nullable=False, default=True)

    skill = db.relationship("Skill", lazy="joined")


class LearningRoadmap(db.Model):
    __tablename__ = "learning_roadmaps"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    target_role = db.Column(db.String(120), nullable=False)
    summary = db.Column(db.Text)
    total_weeks = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)

    user = db.relationship("User", back_populates="roadmaps")
    items = db.relationship("RoadmapItem", back_populates="roadmap", cascade="all, delete-orphan",
                            passive_deletes=True, order_by="RoadmapItem.position")

    @property
    def progress(self):
        if not self.items:
            return 0
        return round(100 * sum(1 for i in self.items if i.is_completed) / len(self.items))


class RoadmapItem(db.Model):
    __tablename__ = "roadmap_items"

    STAGES = ("beginner", "intermediate", "advanced")

    id = db.Column(db.Integer, primary_key=True)
    roadmap_id = db.Column(db.Integer, db.ForeignKey("learning_roadmaps.id", ondelete="CASCADE"),
                           nullable=False, index=True)
    stage = db.Column(db.String(20), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    skill_name = db.Column(db.String(80))
    estimated_weeks = db.Column(db.Integer, nullable=False, default=1)
    resources = db.Column(db.JSON)  # [{"title", "url", "provider", "verified": bool}]
    is_completed = db.Column(db.Boolean, nullable=False, default=False)
    completed_at = db.Column(db.DateTime)

    roadmap = db.relationship("LearningRoadmap", back_populates="items")


# ---------------------------------------------------------------------------
# Resume Builder
# ---------------------------------------------------------------------------
class ResumeTemplate(TimestampMixin, db.Model):
    """A visual style for built resumes (modern, professional, minimal, creative, ats)."""
    __tablename__ = "resume_templates"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(30), nullable=False, unique=True)
    name = db.Column(db.String(60), nullable=False)
    description = db.Column(db.String(255), nullable=False)
    accent_color = db.Column(db.String(7), nullable=False, default="#4f46e5")
    font_family = db.Column(db.String(30), nullable=False, default="Helvetica")
    is_ats_friendly = db.Column(db.Boolean, nullable=False, default=False)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    sort_order = db.Column(db.Integer, nullable=False, default=0)


class GeneratedResume(TimestampMixin, db.Model):
    """A resume built by a student in the Resume Builder."""
    __tablename__ = "generated_resumes"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    template_id = db.Column(db.Integer, db.ForeignKey("resume_templates.id", ondelete="RESTRICT"),
                            nullable=False, index=True)
    title = db.Column(db.String(120), nullable=False)
    target_role = db.Column(db.String(120))

    # Personal information
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(255))
    phone = db.Column(db.String(40))
    address = db.Column(db.String(200))
    linkedin_url = db.Column(db.String(255))
    portfolio_url = db.Column(db.String(255))
    summary = db.Column(db.Text)

    # Generated PDF (stored privately under uploads/generated)
    pdf_filename = db.Column(db.String(64), unique=True)
    pdf_generated_at = db.Column(PreciseDateTime)
    content_updated_at = db.Column(PreciseDateTime, nullable=False, default=utcnow)  # last edit of resume content

    # Link to the AI Resume Analyzer (resumes table) for feedback
    analysis_resume_id = db.Column(db.Integer, db.ForeignKey("resumes.id", ondelete="SET NULL"))

    user = db.relationship("User", back_populates="generated_resumes")
    template = db.relationship("ResumeTemplate")
    analysis_resume = db.relationship("Resume")
    sections = db.relationship("ResumeSection", back_populates="resume", cascade="all, delete-orphan",
                               passive_deletes=True,
                               order_by="ResumeSection.position")

    @property
    def pdf_is_stale(self):
        return self.pdf_generated_at is None or self.content_updated_at > self.pdf_generated_at

    def entries(self, section_type):
        return [s for s in self.sections if s.section_type == section_type]


class ResumeSection(db.Model):
    """One entry of a built resume (an education, job, skill, project or certification)."""
    __tablename__ = "resume_sections"
    __table_args__ = (db.Index("ix_resume_sections_order", "generated_resume_id", "section_type", "position"),)

    TYPES = ("education", "experience", "skill", "project", "certification")

    id = db.Column(db.Integer, primary_key=True)
    generated_resume_id = db.Column(db.Integer, db.ForeignKey("generated_resumes.id", ondelete="CASCADE"),
                                    nullable=False)
    section_type = db.Column(db.String(20), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    data = db.Column(db.JSON, nullable=False)

    resume = db.relationship("GeneratedResume", back_populates="sections")
