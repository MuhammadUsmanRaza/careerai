"""Smart Job Recommendations and Skill Gap Analyzer."""
from flask import abort, render_template, request
from flask_login import current_user

from app.decorators import student_required
from app.jobs import bp
from app.models import Job
from app.services.recommendation_service import WEIGHTS, build_resources, match_job, rank_jobs, user_skill_set
from extensions import db


@bp.route("/")
@student_required
def index():
    q = request.args.get("q", "").strip()[:100]
    location = request.args.get("location", "").strip()[:100]
    job_type = request.args.get("type", "").strip()
    sort = request.args.get("sort", "match")

    query = Job.query.filter_by(is_active=True)
    if q:
        query = query.filter(Job.title.ilike(f"%{q}%"))  # parameterised by SQLAlchemy
    if location:
        query = query.filter(Job.location.ilike(f"%{location}%"))
    if job_type in Job.JOB_TYPES:
        query = query.filter(Job.job_type == job_type)

    results = rank_jobs(current_user, query.order_by(Job.created_at.desc()).all())
    if sort == "newest":
        results.sort(key=lambda r: r["job"].created_at, reverse=True)

    locations = sorted({loc for (loc,) in db.session.query(Job.location).filter_by(is_active=True).distinct()})
    return render_template("jobs/list.html", results=results, q=q, location=location, job_type=job_type,
                           sort=sort, job_types=Job.JOB_TYPES, locations=locations,
                           has_skills=bool(current_user.skills), weights=WEIGHTS)


@bp.route("/<int:job_id>")
@student_required
def detail(job_id):
    job = db.session.get(Job, job_id)
    if job is None or not job.is_active:
        abort(404)
    match = match_job(user_skill_set(current_user), job)
    return render_template("jobs/detail.html", job=job, match=match, weights=WEIGHTS)


@bp.route("/skill-gap")
@student_required
def skill_gap():
    jobs = Job.query.filter_by(is_active=True).order_by(Job.title).all()
    job_id = request.args.get("job_id", type=int)
    selected = next((j for j in jobs if j.id == job_id), None)
    analysis = None
    if selected:
        match = match_job(user_skill_set(current_user), selected)
        learn = [{"skill": m["name"], "importance": m["importance"],
                  "resources": build_resources(m["name"], [])} for m in match["missing"]]
        analysis = {"match": match, "learn": learn,
                    "required_missing": sum(1 for m in match["missing"] if m["importance"] == "required")}
    return render_template("jobs/skill_gap.html", jobs=jobs, selected=selected, analysis=analysis,
                           user_skills=current_user.skills)
