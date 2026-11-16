"""Landing page, student dashboard and profile management."""
from collections import Counter

from flask import flash, redirect, render_template, url_for
from flask_login import current_user, login_required, login_user

from app.dashboard import bp
from app.decorators import student_required
from app.forms import AddSkillForm, ChangePasswordForm, EmptyForm, ProfileForm
from app.models import (CareerRecommendation, GeneratedResume, Interview, Job, LearningRoadmap, Resume,
                        ResumeAnalysis, Skill, UserSkill)
from app.services.recommendation_service import get_or_create_skill, rank_jobs
from extensions import db


@bp.route("/")
def landing():
    if current_user.is_authenticated:
        return redirect(url_for("admin.dashboard") if current_user.is_admin else url_for("dashboard.index"))
    return render_template("landing.html")


def _recent_activity(user, limit=8):
    events = []
    for r in Resume.query.filter_by(user_id=user.id).order_by(Resume.uploaded_at.desc()).limit(limit):
        events.append({"time": r.uploaded_at, "icon": "file-earmark-arrow-up", "color": "primary",
                       "text": f"Uploaded resume “{r.original_filename}”",
                       "url": url_for("resume.view", resume_id=r.id)})
    for a in ResumeAnalysis.query.filter_by(user_id=user.id).order_by(ResumeAnalysis.created_at.desc()).limit(limit):
        events.append({"time": a.created_at, "icon": "clipboard-data", "color": "purple",
                       "text": f"Resume analysed — score {a.overall_score}/100",
                       "url": url_for("resume.view", resume_id=a.resume_id)})
    for i in Interview.query.filter_by(user_id=user.id).order_by(Interview.started_at.desc()).limit(limit):
        text = (f"Completed {i.difficulty} interview for {i.job_role} — {i.overall_score}/100"
                if i.status == Interview.STATUS_COMPLETED else f"Started {i.difficulty} interview for {i.job_role}")
        events.append({"time": i.completed_at or i.started_at, "icon": "chat-square-dots", "color": "info",
                       "text": text, "url": url_for("interview.view", interview_id=i.id)})
    for rm in LearningRoadmap.query.filter_by(user_id=user.id).order_by(LearningRoadmap.created_at.desc()).limit(limit):
        events.append({"time": rm.created_at, "icon": "signpost-split", "color": "success",
                       "text": f"Generated learning roadmap for {rm.target_role}",
                       "url": url_for("career.roadmap_view", roadmap_id=rm.id)})
    for g in (GeneratedResume.query.filter_by(user_id=user.id)
              .order_by(GeneratedResume.updated_at.desc()).limit(limit)):
        events.append({"time": g.updated_at, "icon": "file-earmark-richtext", "color": "purple",
                       "text": f"Edited built resume “{g.title}”",
                       "url": url_for("builder.edit", resume_id=g.id)})
    latest_batch = (CareerRecommendation.query.filter_by(user_id=user.id)
                    .order_by(CareerRecommendation.created_at.desc()).first())
    if latest_batch:
        events.append({"time": latest_batch.created_at, "icon": "compass", "color": "warning",
                       "text": "Received AI career recommendations", "url": url_for("career.guidance")})
    events.sort(key=lambda e: e["time"], reverse=True)
    return events[:limit]


@bp.route("/dashboard")
@login_required
def index():
    if current_user.is_admin:
        return redirect(url_for("admin.dashboard"))
    user = current_user

    analyses = (ResumeAnalysis.query.filter_by(user_id=user.id)
                .order_by(ResumeAnalysis.created_at.asc()).all())
    latest_analysis = analyses[-1] if analyses else None

    completed = (Interview.query.filter_by(user_id=user.id, status=Interview.STATUS_COMPLETED)
                 .order_by(Interview.completed_at.asc()).all())
    avg_interview = round(sum(i.overall_score for i in completed) / len(completed)) if completed else None

    job_matches = rank_jobs(user, Job.query.filter_by(is_active=True).all(), limit=3) if user.skills else []

    latest_rec = (CareerRecommendation.query.filter_by(user_id=user.id)
                  .order_by(CareerRecommendation.created_at.desc()).first())
    careers = []
    if latest_rec:
        careers = (CareerRecommendation.query.filter_by(user_id=user.id, batch_id=latest_rec.batch_id)
                   .order_by(CareerRecommendation.match_score.desc()).limit(3).all())

    # Skill suggestions: gaps reported by the latest resume analysis + gaps in best-matching jobs
    owned = {n.lower() for n in user.skill_names()}
    suggestion_counter = Counter()
    if latest_analysis:
        for s in latest_analysis.missing_skills or []:
            suggestion_counter[s] += 2
    for m in job_matches:
        for s in m["missing"]:
            suggestion_counter[s["name"]] += 1
    skill_suggestions = [s for s, _ in suggestion_counter.most_common(12) if s.lower() not in owned][:6]

    category_counts = Counter(us.skill.category for us in user.skills)
    charts = {
        "interviews": {
            "labels": [i.completed_at.strftime("%d %b") for i in completed[-10:]],
            "scores": [i.overall_score for i in completed[-10:]],
        },
        "resumes": {
            "labels": [a.created_at.strftime("%d %b") for a in analyses[-10:]],
            "scores": [a.overall_score for a in analyses[-10:]],
        },
        "skills": {"labels": list(category_counts.keys()), "counts": list(category_counts.values())},
    }

    roadmap = (LearningRoadmap.query.filter_by(user_id=user.id)
               .order_by(LearningRoadmap.created_at.desc()).first())

    return render_template(
        "dashboard/index.html",
        completion=user.profile_completion(),
        latest_analysis=latest_analysis,
        interviews_completed=len(completed),
        avg_interview=avg_interview,
        job_matches=job_matches,
        careers=careers,
        skill_suggestions=skill_suggestions,
        activities=_recent_activity(user),
        charts=charts,
        roadmap=roadmap,
    )


@bp.route("/profile", methods=["GET", "POST"])
@student_required
def profile():
    form = ProfileForm(obj=current_user, prefix="profile")
    pw_form = ChangePasswordForm(prefix="pw")
    skill_form = AddSkillForm(prefix="skill")

    if form.submit.data and form.validate_on_submit():
        form.populate_obj(current_user)
        current_user.full_name = current_user.full_name.strip()
        db.session.commit()
        flash("Profile updated.", "success")
        return redirect(url_for("dashboard.profile"))

    if pw_form.submit.data and pw_form.validate_on_submit():
        if not current_user.check_password(pw_form.current_password.data):
            pw_form.current_password.errors.append("Current password is incorrect.")
        else:
            user = current_user._get_current_object()
            user.set_password(pw_form.new_password.data)
            db.session.commit()
            login_user(user)  # re-issue this session; all other sessions and remember-me cookies are now invalid
            flash("Password changed successfully. Other devices have been signed out.", "success")
            return redirect(url_for("dashboard.profile"))

    all_skills = Skill.query.order_by(Skill.name).all()
    return render_template("dashboard/profile.html", form=form, pw_form=pw_form, skill_form=skill_form,
                           all_skills=all_skills, delete_form=EmptyForm(),
                           completion=current_user.profile_completion())


@bp.route("/profile/skills", methods=["POST"])
@student_required
def add_skill():
    form = AddSkillForm(prefix="skill")
    if form.validate_on_submit():
        skill = get_or_create_skill(form.name.data)
        if skill is None:
            flash("Please enter a skill name.", "warning")
        else:
            existing = UserSkill.query.filter_by(user_id=current_user.id, skill_id=skill.id).first()
            if existing:
                existing.proficiency = form.proficiency.data
                flash(f"Updated {skill.name} to {form.proficiency.data}.", "info")
            else:
                db.session.add(UserSkill(user_id=current_user.id, skill_id=skill.id,
                                         proficiency=form.proficiency.data, source="manual"))
                flash(f"Added {skill.name} to your skills.", "success")
            db.session.commit()
    else:
        flash("Could not add skill: " + "; ".join(e for errs in form.errors.values() for e in errs), "danger")
    return redirect(url_for("dashboard.profile") + "#skills")


@bp.route("/profile/skills/<int:user_skill_id>/delete", methods=["POST"])
@student_required
def delete_skill(user_skill_id):
    form = EmptyForm()
    if form.validate_on_submit():
        user_skill = UserSkill.query.filter_by(id=user_skill_id, user_id=current_user.id).first_or_404()
        name = user_skill.skill.name
        db.session.delete(user_skill)
        db.session.commit()
        flash(f"Removed {name}.", "info")
    return redirect(url_for("dashboard.profile") + "#skills")
