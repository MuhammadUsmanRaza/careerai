"""Admin dashboard: statistics, users, activity, jobs and skills management."""
from collections import Counter
from datetime import timedelta

from flask import abort, flash, redirect, render_template, request, url_for
from flask_login import current_user
from sqlalchemy import func

from app.admin import bp
from app.decorators import admin_required, safe_referrer
from app.forms import EmptyForm, JobForm, RenameCategoryForm, SkillForm
from app.models import (CareerRecommendation, Interview, Job, JobSkill, LearningRoadmap, Resume,
                        ResumeAnalysis, Skill, User, utcnow)
from app.services import pdf_service, resume_service
from app.services.recommendation_service import get_or_create_skill, normalize
from extensions import db


@bp.route("/")
@admin_required
def dashboard():
    students = User.query.filter_by(role=User.ROLE_STUDENT)
    avg_resume = db.session.query(func.avg(ResumeAnalysis.overall_score)).scalar()
    avg_interview = (db.session.query(func.avg(Interview.overall_score))
                     .filter(Interview.status == Interview.STATUS_COMPLETED).scalar())
    stats = {
        "users": User.query.count(),
        "students": students.count(),
        "active_students": students.filter_by(is_active_account=True).count(),
        "resumes": Resume.query.count(),
        "analyses": ResumeAnalysis.query.count(),
        "avg_resume": round(avg_resume) if avg_resume is not None else None,
        "interviews": Interview.query.count(),
        "interviews_completed": Interview.query.filter_by(status=Interview.STATUS_COMPLETED).count(),
        "avg_interview": round(avg_interview) if avg_interview is not None else None,
        "jobs": Job.query.filter_by(is_active=True).count(),
        "skills": Skill.query.count(),
        "roadmaps": LearningRoadmap.query.count(),
        "career_batches": db.session.query(func.count(func.distinct(CareerRecommendation.batch_id))).scalar(),
    }

    today = utcnow().date()
    days = [today - timedelta(days=i) for i in range(13, -1, -1)]
    since = utcnow() - timedelta(days=14)
    reg_counter = Counter(u.created_at.date() for u in
                          User.query.filter(User.created_at >= since, User.role == User.ROLE_STUDENT))
    diff_counter = Counter(d for (d,) in db.session.query(Interview.difficulty))
    buckets = Counter()
    for (score,) in db.session.query(ResumeAnalysis.overall_score):
        buckets[min(score // 20, 4)] += 1
    charts = {
        "registrations": {"labels": [d.strftime("%d %b") for d in days], "counts": [reg_counter[d] for d in days]},
        "difficulty": {"labels": list(Interview.DIFFICULTIES),
                       "counts": [diff_counter[d] for d in Interview.DIFFICULTIES]},
        "resume_scores": {"labels": ["0-19", "20-39", "40-59", "60-79", "80-100"],
                          "counts": [buckets[i] for i in range(5)]},
    }
    recent_users = students.order_by(User.created_at.desc()).limit(5).all()
    recent_interviews = Interview.query.order_by(Interview.started_at.desc()).limit(5).all()
    return render_template("admin/dashboard.html", stats=stats, charts=charts, recent_users=recent_users,
                           recent_interviews=recent_interviews)


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------
@bp.route("/users")
@admin_required
def users():
    q = request.args.get("q", "").strip()[:100]
    query = User.query.filter_by(role=User.ROLE_STUDENT)
    if q:
        query = query.filter((User.full_name.ilike(f"%{q}%")) | (User.email.ilike(f"%{q}%")))
    page = query.order_by(User.created_at.desc()).paginate(per_page=15, error_out=False)
    return render_template("admin/users.html", page=page, q=q, action_form=EmptyForm())


@bp.route("/users/<int:user_id>")
@admin_required
def user_detail(user_id):
    user = db.session.get(User, user_id) or abort(404)
    analyses = (ResumeAnalysis.query.filter_by(user_id=user.id)
                .order_by(ResumeAnalysis.created_at.desc()).limit(10).all())
    interviews = Interview.query.filter_by(user_id=user.id).order_by(Interview.started_at.desc()).limit(10).all()
    return render_template("admin/user_detail.html", user=user, analyses=analyses, interviews=interviews,
                           action_form=EmptyForm())


@bp.route("/users/<int:user_id>/toggle", methods=["POST"])
@admin_required
def user_toggle(user_id):
    user = db.session.get(User, user_id) or abort(404)
    if not EmptyForm().validate_on_submit():
        abort(400)
    if user.id == current_user.id or user.is_admin:
        flash("Administrator accounts cannot be deactivated here.", "warning")
    else:
        user.is_active_account = not user.is_active_account
        db.session.commit()
        flash(f"{user.full_name} is now {'active' if user.is_active_account else 'deactivated'}.", "success")
    return redirect(safe_referrer(url_for("admin.users")))


@bp.route("/users/<int:user_id>/delete", methods=["POST"])
@admin_required
def user_delete(user_id):
    user = db.session.get(User, user_id) or abort(404)
    if not EmptyForm().validate_on_submit():
        abort(400)
    if user.is_admin:
        flash("Administrator accounts cannot be deleted here.", "warning")
        return redirect(url_for("admin.users"))
    files = [r.stored_filename for r in user.resumes]
    built_pdfs = [g.pdf_filename for g in user.generated_resumes if g.pdf_filename]
    name = user.full_name
    db.session.delete(user)
    db.session.commit()
    for f in files:
        resume_service.delete_file(f)
    for f in built_pdfs:
        pdf_service.delete_generated(f)
    flash(f"Deleted {name} and all of their data.", "info")
    return redirect(url_for("admin.users"))


# ---------------------------------------------------------------------------
# Activity
# ---------------------------------------------------------------------------
@bp.route("/activity")
@admin_required
def activity():
    tab = request.args.get("tab", "resumes")
    if tab == "interviews":
        page = Interview.query.order_by(Interview.started_at.desc()).paginate(per_page=20, error_out=False)
    else:
        tab = "resumes"
        page = ResumeAnalysis.query.order_by(ResumeAnalysis.created_at.desc()).paginate(per_page=20,
                                                                                         error_out=False)
    return render_template("admin/activity.html", tab=tab, page=page)


# ---------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------
def _split_skills(text):
    seen, out = set(), []
    for s in (text or "").split(","):
        s = s.strip()
        if s and normalize(s) not in seen:
            seen.add(normalize(s))
            out.append(s)
    return out[:20]


def _apply_job_skills(job, form):
    job.skills.clear()
    db.session.flush()
    added = set()
    for importance, field in (("required", form.required_skills), ("preferred", form.preferred_skills)):
        for name in _split_skills(field.data):
            skill = get_or_create_skill(name)
            if skill and skill.id not in added:
                job.skills.append(JobSkill(skill=skill, importance=importance))
                added.add(skill.id)


@bp.route("/jobs")
@admin_required
def jobs():
    all_jobs = Job.query.order_by(Job.created_at.desc()).all()
    return render_template("admin/jobs.html", jobs=all_jobs, action_form=EmptyForm())


@bp.route("/jobs/new", methods=["GET", "POST"])
@admin_required
def job_new():
    form = JobForm()
    if form.validate_on_submit():
        job = Job(created_by=current_user.id)
        form.populate_obj(job)
        db.session.add(job)
        _apply_job_skills(job, form)
        db.session.commit()
        flash("Job listing created.", "success")
        return redirect(url_for("admin.jobs"))
    return render_template("admin/job_form.html", form=form, job=None)


@bp.route("/jobs/<int:job_id>/edit", methods=["GET", "POST"])
@admin_required
def job_edit(job_id):
    job = db.session.get(Job, job_id) or abort(404)
    form = JobForm(obj=job)
    if request.method == "GET":
        form.required_skills.data = ", ".join(js.skill.name for js in job.skills if js.importance == "required")
        form.preferred_skills.data = ", ".join(js.skill.name for js in job.skills if js.importance == "preferred")
    if form.validate_on_submit():
        form.populate_obj(job)
        _apply_job_skills(job, form)
        db.session.commit()
        flash("Job listing updated.", "success")
        return redirect(url_for("admin.jobs"))
    return render_template("admin/job_form.html", form=form, job=job)


@bp.route("/jobs/<int:job_id>/toggle", methods=["POST"])
@admin_required
def job_toggle(job_id):
    job = db.session.get(Job, job_id) or abort(404)
    if not EmptyForm().validate_on_submit():
        abort(400)
    job.is_active = not job.is_active
    db.session.commit()
    flash(f"“{job.title}” is now {'visible' if job.is_active else 'hidden'}.", "success")
    return redirect(url_for("admin.jobs"))


@bp.route("/jobs/<int:job_id>/delete", methods=["POST"])
@admin_required
def job_delete(job_id):
    job = db.session.get(Job, job_id) or abort(404)
    if not EmptyForm().validate_on_submit():
        abort(400)
    title = job.title
    db.session.delete(job)
    db.session.commit()
    flash(f"Deleted job “{title}”.", "info")
    return redirect(url_for("admin.jobs"))


# ---------------------------------------------------------------------------
# Skills & categories
# ---------------------------------------------------------------------------
@bp.route("/skills", methods=["GET", "POST"])
@admin_required
def skills():
    form = SkillForm(prefix="new")
    rename_form = RenameCategoryForm(prefix="cat")
    categories = sorted({c for (c,) in db.session.query(Skill.category).distinct()})
    rename_form.old_category.choices = [(c, c) for c in categories]

    if form.submit.data and form.validate_on_submit():
        name = " ".join(form.name.data.split())
        if any(normalize(s.name) == normalize(name) for s in Skill.query.all()):
            flash(f"A skill named “{name}” already exists.", "warning")
        else:
            db.session.add(Skill(name=name, category=form.category.data.strip()))
            db.session.commit()
            flash(f"Added skill “{name}”.", "success")
        return redirect(url_for("admin.skills"))

    if rename_form.submit.data and rename_form.validate_on_submit():
        new = rename_form.new_category.data.strip()
        count = Skill.query.filter_by(category=rename_form.old_category.data).update({"category": new})
        db.session.commit()
        flash(f"Moved {count} skill(s) to category “{new}”.", "success")
        return redirect(url_for("admin.skills"))

    grouped = {}
    for skill in Skill.query.order_by(Skill.category, Skill.name).all():
        grouped.setdefault(skill.category, []).append(skill)
    usage = dict(db.session.query(JobSkill.skill_id, func.count(JobSkill.id)).group_by(JobSkill.skill_id).all())
    return render_template("admin/skills.html", form=form, rename_form=rename_form, grouped=grouped,
                           categories=categories, usage=usage, action_form=EmptyForm())


@bp.route("/skills/<int:skill_id>/category", methods=["POST"])
@admin_required
def skill_category(skill_id):
    skill = db.session.get(Skill, skill_id) or abort(404)
    if not EmptyForm().validate_on_submit():
        abort(400)
    category = (request.form.get("category") or "").strip()[:60]
    if category:
        skill.category = category
        db.session.commit()
        flash(f"“{skill.name}” moved to {category}.", "success")
    return redirect(url_for("admin.skills"))


@bp.route("/skills/<int:skill_id>/delete", methods=["POST"])
@admin_required
def skill_delete(skill_id):
    skill = db.session.get(Skill, skill_id) or abort(404)
    if not EmptyForm().validate_on_submit():
        abort(400)
    name = skill.name
    db.session.delete(skill)
    db.session.commit()
    flash(f"Deleted skill “{name}” (removed from all jobs and profiles).", "info")
    return redirect(url_for("admin.skills"))
