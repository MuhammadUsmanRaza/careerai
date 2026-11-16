"""AI Career Guidance and Personalised Learning Roadmaps."""
import uuid

from flask import abort, flash, jsonify, redirect, render_template, request, url_for
from flask_login import current_user

from app.career import bp
from app.decorators import get_owned_or_404, student_required
from app.forms import CareerProfileForm, EmptyForm, RoadmapForm
from app.models import (CareerRecommendation, Interview, LearningRoadmap, ResumeAnalysis, RoadmapItem,
                        utcnow)
from app.services import ai_service
from app.services.ai_service import AIServiceError
from app.services.recommendation_service import (build_resources, compare_skill_lists, search_link,
                                                 user_skill_set)
from extensions import db


def _profile_for_ai(user):
    latest = (ResumeAnalysis.query.filter_by(user_id=user.id)
              .order_by(ResumeAnalysis.created_at.desc()).first())
    completed = Interview.query.filter_by(user_id=user.id, status=Interview.STATUS_COMPLETED).all()
    return {
        "Education level": user.education_level,
        "Field of study": user.field_of_study,
        "Institution": user.institution,
        "Expected graduation": user.graduation_year,
        "Skills (with proficiency)": ", ".join(f"{us.skill.name} ({us.proficiency})" for us in user.skills),
        "Interests": user.interests,
        "Career goal": user.career_goal,
        "Headline": user.headline,
        "About": (user.bio or "")[:600],
        "Latest resume assessment": (f"score {latest.overall_score}/100 — {latest.summary}" if latest else None),
        "Skills detected in resume": ", ".join(latest.detected_skills or []) if latest else None,
        "Mock interviews": (", ".join(f"{i.job_role} ({i.difficulty}): {i.overall_score}/100" for i in completed[-5:])
                            if completed else None),
    }


def _decorate(recs, user):
    skills = user_skill_set(user)
    out = []
    for rec in recs:
        gap = compare_skill_lists(skills, rec.required_skills or [])
        resources = []
        for skill_name in gap["missing"][:2]:
            resources.extend(build_resources(skill_name, [])[:1])
        for name in rec.suggested_resources or []:
            resources.append({"title": name, "url": search_link(name), "provider": "Web search",
                              "verified": False})
        out.append({"rec": rec, "gap": gap, "resources": resources[:5]})
    return out


@bp.route("/", methods=["GET", "POST"])
@student_required
def guidance():
    form = CareerProfileForm(obj=current_user)
    if form.validate_on_submit():
        form.populate_obj(current_user)
        db.session.commit()
        try:
            careers = ai_service.recommend_careers(_profile_for_ai(current_user), user_id=current_user.id)
        except AIServiceError as exc:
            flash(f"Could not generate recommendations: {exc.message}", "danger")
            return redirect(url_for("career.guidance"))
        batch = uuid.uuid4().hex
        for c in careers:
            db.session.add(CareerRecommendation(
                user_id=current_user.id, batch_id=batch, career_title=c["title"], match_score=c["match_score"],
                reason=c["reason"], required_skills=c["required_skills"],
                skills_to_develop=c["skills_to_develop"], suggested_resources=c["resources"],
                outlook=c["outlook"]))
        db.session.commit()
        flash("Your personalised career recommendations are ready.", "success")
        return redirect(url_for("career.guidance"))

    latest = (CareerRecommendation.query.filter_by(user_id=current_user.id)
              .order_by(CareerRecommendation.created_at.desc()).first())
    recs = []
    if latest:
        recs = (CareerRecommendation.query.filter_by(user_id=current_user.id, batch_id=latest.batch_id)
                .order_by(CareerRecommendation.match_score.desc()).all())
    return render_template("career/guidance.html", form=form, items=_decorate(recs, current_user),
                           generated_at=latest.created_at if latest else None,
                           skill_count=len(current_user.skills))


# ---------------------------------------------------------------------------
# Learning roadmaps
# ---------------------------------------------------------------------------
@bp.route("/roadmaps", methods=["GET", "POST"])
@student_required
def roadmaps():
    form = RoadmapForm()
    if request.method == "GET":
        form.target_role.data = request.args.get("role", "")[:120] or None
        form.missing_skills.data = request.args.get("skills", "")[:600] or None
    if form.validate_on_submit():
        missing = [s.strip() for s in (form.missing_skills.data or "").split(",") if s.strip()][:15]
        try:
            plan = ai_service.generate_roadmap(form.target_role.data.strip(), current_user.skill_names(),
                                               missing, form.hours_per_week.data, user_id=current_user.id)
        except AIServiceError as exc:
            flash(f"Could not generate the roadmap: {exc.message}", "danger")
            return render_template("career/roadmaps.html", form=form, roadmaps=_my_roadmaps(),
                                   delete_form=EmptyForm())
        roadmap = LearningRoadmap(user_id=current_user.id, target_role=form.target_role.data.strip(),
                                  summary=plan["summary"])
        position, total = 0, 0
        for stage in RoadmapItem.STAGES:
            for item in plan["stages"].get(stage, []):
                position += 1
                total += item["weeks"]
                roadmap.items.append(RoadmapItem(
                    stage=stage, position=position, title=item["title"], description=item["description"],
                    skill_name=item["skill"] or None, estimated_weeks=item["weeks"],
                    resources=build_resources(item["skill"], item["resources"])))
        roadmap.total_weeks = total
        db.session.add(roadmap)
        db.session.commit()
        flash("Your learning roadmap is ready.", "success")
        return redirect(url_for("career.roadmap_view", roadmap_id=roadmap.id))
    return render_template("career/roadmaps.html", form=form, roadmaps=_my_roadmaps(), delete_form=EmptyForm())


def _my_roadmaps():
    return (LearningRoadmap.query.filter_by(user_id=current_user.id)
            .order_by(LearningRoadmap.created_at.desc()).all())


@bp.route("/roadmaps/<int:roadmap_id>")
@student_required
def roadmap_view(roadmap_id):
    roadmap = get_owned_or_404(LearningRoadmap, roadmap_id)
    stages = {s: [i for i in roadmap.items if i.stage == s] for s in RoadmapItem.STAGES}
    return render_template("career/roadmap_view.html", roadmap=roadmap, stages=stages, delete_form=EmptyForm())


@bp.route("/roadmaps/items/<int:item_id>/toggle", methods=["POST"])
@student_required
def toggle_item(item_id):
    item = db.session.get(RoadmapItem, item_id)
    if item is None or item.roadmap.user_id != current_user.id:
        abort(404)
    item.is_completed = not item.is_completed
    item.completed_at = utcnow() if item.is_completed else None
    db.session.commit()
    if request.is_json or request.accept_mimetypes.best == "application/json":
        return jsonify(ok=True, completed=item.is_completed, progress=item.roadmap.progress)
    return redirect(url_for("career.roadmap_view", roadmap_id=item.roadmap_id))


@bp.route("/roadmaps/<int:roadmap_id>/delete", methods=["POST"])
@student_required
def roadmap_delete(roadmap_id):
    roadmap = get_owned_or_404(LearningRoadmap, roadmap_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    db.session.delete(roadmap)
    db.session.commit()
    flash("Roadmap deleted.", "info")
    return redirect(url_for("career.roadmaps"))
