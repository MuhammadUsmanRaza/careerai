"""AI Resume Analyzer: upload, extract, analyse, review."""
from flask import (abort, current_app, flash, redirect, render_template, send_from_directory,
                   url_for)
from flask_login import current_user

from app.decorators import get_owned_or_404, student_required
from app.forms import EmptyForm, ResumeUploadForm
from app.models import GeneratedResume, Resume, ResumeAnalysis, UserSkill
from app.resume import bp
from app.services import ai_service, resume_service
from app.services.ai_service import AIServiceError
from app.services.recommendation_service import get_or_create_skill
from extensions import db


def run_analysis(resume):
    """Call Gemini for a resume and persist the result. Raises AIServiceError."""
    result = ai_service.analyze_resume(resume.extracted_text, resume.target_role, user_id=current_user.id)
    analysis = ResumeAnalysis(
        resume_id=resume.id, user_id=resume.user_id, model_name=ai_service.model_name(), **result)
    db.session.add(analysis)
    db.session.commit()
    return analysis


@bp.route("/", methods=["GET", "POST"])
@student_required
def upload():
    form = ResumeUploadForm()
    if form.validate_on_submit():
        file = form.resume.data
        try:
            safe_name, ext, size = resume_service.validate_upload(file)
        except resume_service.ResumeError as exc:
            flash(str(exc), "danger")
            return redirect(url_for("resume.upload"))

        stored = resume_service.save_upload(file, ext)
        try:
            text = resume_service.extract_text(stored, ext)
        except resume_service.ResumeError as exc:
            resume_service.delete_file(stored)
            flash(str(exc), "danger")
            return redirect(url_for("resume.upload"))

        resume = Resume(user_id=current_user.id, original_filename=safe_name, stored_filename=stored,
                        file_type=ext, file_size=size, extracted_text=text, word_count=len(text.split()),
                        target_role=(form.target_role.data or "").strip() or None)
        db.session.add(resume)
        db.session.commit()

        try:
            run_analysis(resume)
            flash("Your resume has been analysed.", "success")
        except AIServiceError as exc:
            flash(f"Resume uploaded, but AI analysis failed: {exc.message}", "danger")
        return redirect(url_for("resume.view", resume_id=resume.id))

    resumes = Resume.query.filter_by(user_id=current_user.id).order_by(Resume.uploaded_at.desc()).all()
    return render_template("resume/upload.html", form=form, resumes=resumes, delete_form=EmptyForm())


@bp.route("/<int:resume_id>")
@student_required
def view(resume_id):
    resume = get_owned_or_404(Resume, resume_id)
    analysis = resume.latest_analysis
    owned = {n.lower() for n in current_user.skill_names()}
    new_skills = [s for s in (analysis.detected_skills or [])] if analysis else []
    new_skills = [s for s in new_skills if s.lower() not in owned]
    built = GeneratedResume.query.filter_by(user_id=current_user.id, analysis_resume_id=resume.id).first()
    return render_template("resume/result.html", resume=resume, analysis=analysis, new_skills=new_skills,
                           action_form=EmptyForm(), built=built)


@bp.route("/<int:resume_id>/analyze", methods=["POST"])
@student_required
def analyze(resume_id):
    resume = get_owned_or_404(Resume, resume_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    try:
        run_analysis(resume)
        flash("Analysis complete.", "success")
    except AIServiceError as exc:
        flash(f"AI analysis failed: {exc.message}", "danger")
    return redirect(url_for("resume.view", resume_id=resume.id))


@bp.route("/<int:resume_id>/import-skills", methods=["POST"])
@student_required
def import_skills(resume_id):
    resume = get_owned_or_404(Resume, resume_id)
    analysis = resume.latest_analysis
    if not EmptyForm().validate_on_submit() or analysis is None:
        abort(400)
    added = 0
    for name in analysis.detected_skills or []:
        skill = get_or_create_skill(name)
        if skill and not UserSkill.query.filter_by(user_id=current_user.id, skill_id=skill.id).first():
            db.session.add(UserSkill(user_id=current_user.id, skill_id=skill.id,
                                     proficiency="intermediate", source="resume"))
            db.session.flush()
            added += 1
    db.session.commit()
    flash(f"Added {added} skill(s) from your resume to your profile." if added
          else "All detected skills are already in your profile.", "success" if added else "info")
    return redirect(url_for("resume.view", resume_id=resume.id))


@bp.route("/<int:resume_id>/download")
@student_required
def download(resume_id):
    resume = get_owned_or_404(Resume, resume_id)
    return send_from_directory(current_app.config["UPLOAD_FOLDER"], resume.stored_filename,
                               as_attachment=True, download_name=resume.original_filename)


@bp.route("/<int:resume_id>/delete", methods=["POST"])
@student_required
def delete(resume_id):
    resume = get_owned_or_404(Resume, resume_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    stored = resume.stored_filename
    db.session.delete(resume)
    db.session.commit()
    resume_service.delete_file(stored)
    flash("Resume and its analyses were deleted.", "info")
    return redirect(url_for("resume.upload"))
