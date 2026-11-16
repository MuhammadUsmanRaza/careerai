"""AI Resume Builder: templates, multi-step editor, AI writing assistant, PDF, management, analysis."""
import os
import shutil
import uuid

from flask import (abort, current_app, flash, jsonify, redirect, render_template, request,
                   send_from_directory, url_for)
from flask_login import current_user

from app.builder import bp
from app.decorators import get_owned_or_404, safe_referrer, student_required
from app.forms import EmptyForm
from sqlalchemy.orm import selectinload

from app.models import GeneratedResume, Resume, ResumeTemplate, utcnow
from app.services import ai_service, pdf_service, resume_service
from app.services import resume_builder_service as rbs
from app.services.ai_service import AIServiceError
from extensions import db


def _templates():
    return ResumeTemplate.query.filter_by(is_active=True).order_by(ResumeTemplate.sort_order).all()


def _json_error(message, status=400, **extra):
    return jsonify(ok=False, error=message, **extra), status


# ---------------------------------------------------------------------------
# My resumes & template selection
# ---------------------------------------------------------------------------
@bp.route("/")
@student_required
def index():
    resumes = (GeneratedResume.query.filter_by(user_id=current_user.id)
               .options(selectinload(GeneratedResume.sections))   # entry counts without one query per card
               .order_by(GeneratedResume.updated_at.desc()).all())
    return render_template("builder/index.html", resumes=resumes, action_form=EmptyForm())


@bp.route("/new", methods=["GET", "POST"])
@student_required
def new():
    templates = _templates()
    if request.method == "POST":
        if not EmptyForm().validate_on_submit():
            abort(400)
        template = next((t for t in templates if t.slug == request.form.get("template")), None)
        if template is None:
            flash("Please choose a template.", "warning")
            return redirect(url_for("builder.new"))
        title = " ".join((request.form.get("title") or "").split())[:120] or f"{current_user.first_name}'s resume"
        resume = GeneratedResume(user_id=current_user.id, template=template, title=title,
                                 full_name=current_user.full_name)
        if request.form.get("prefill") == "y":
            rbs.prefill_from_profile(resume, current_user)
        db.session.add(resume)
        db.session.commit()
        flash("Resume created. Fill in each step — the preview updates as you type.", "success")
        return redirect(url_for("builder.edit", resume_id=resume.id))
    return render_template("builder/new.html", templates=templates, action_form=EmptyForm())


# ---------------------------------------------------------------------------
# Editor
# ---------------------------------------------------------------------------
@bp.route("/<int:resume_id>/edit")
@student_required
def edit(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    analysis = resume.analysis_resume.latest_analysis if resume.analysis_resume else None
    return render_template("builder/edit.html", resume=resume, data=rbs.resume_to_dict(resume),
                           templates=_templates(), analysis=analysis, action_form=EmptyForm(),
                           skill_levels=[lvl for lvl in rbs.SKILL_LEVELS if lvl])


@bp.route("/<int:resume_id>/save", methods=["POST"])
@student_required
def save(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    cleaned, errors = rbs.clean_payload(request.get_json(silent=True))
    if errors:
        return _json_error("Please fix the highlighted problems.", 400, errors=errors[:20])
    rbs.apply_payload(resume, cleaned)
    db.session.commit()
    return jsonify(ok=True, saved_at=resume.content_updated_at.strftime("%H:%M:%S"),
                   pdf_stale=resume.pdf_is_stale)


# ---------------------------------------------------------------------------
# AI writing assistant
# ---------------------------------------------------------------------------
@bp.route("/<int:resume_id>/ai/improve", methods=["POST"])
@student_required
def ai_improve(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}
    field = payload.get("field")
    mode = payload.get("mode", "improve")
    text = str(payload.get("text") or "").strip()
    if field not in ai_service.WRITING_FIELDS or mode not in ("improve", "grammar"):
        return _json_error("Unsupported request.")
    if len(text) < 10:
        return _json_error("Write at least a sentence first — the assistant improves your own text.")
    if len(text) > 3000:
        return _json_error("Text is too long (maximum 3000 characters).")
    raw_context = payload.get("context") if isinstance(payload.get("context"), dict) else {}
    context = {str(k)[:40]: str(v)[:300] for k, v in list(raw_context.items())[:8] if v}
    if resume.target_role:
        context.setdefault("target role", resume.target_role)
    try:
        result = ai_service.improve_resume_text(field, mode, text, context, user_id=current_user.id)
    except AIServiceError as exc:
        return _json_error(exc.message, 503, retryable=exc.retryable)
    return jsonify(ok=True, **result)


@bp.route("/<int:resume_id>/ai/skills", methods=["POST"])
@student_required
def ai_skills(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    data = rbs.resume_to_dict(resume)
    text = rbs.to_plain_text(data)
    if len(text) < 80:
        return _json_error("Add your experience, projects or education first, then save — suggestions are "
                           "based only on what you have written.")
    existing = [s["name"] for s in data["skills"]]
    try:
        suggestions = ai_service.suggest_resume_skills(text, existing, resume.target_role, user_id=current_user.id)
    except AIServiceError as exc:
        return _json_error(exc.message, 503, retryable=exc.retryable)
    owned = {e.lower() for e in existing}
    suggestions = [s for s in suggestions if s["name"].lower() not in owned]
    return jsonify(ok=True, skills=suggestions)


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------
def _generate_pdf(resume):
    """(Re)generate the stored PDF for a resume. Returns the unsupported characters, if any."""
    old = resume.pdf_filename
    stored, unsupported = pdf_service.generate_for(resume, rbs.resume_to_dict(resume))
    resume.pdf_filename = stored
    resume.pdf_generated_at = utcnow()
    db.session.commit()
    pdf_service.delete_generated(old)
    return unsupported


def _download_name(resume):
    base = "".join(c if c.isalnum() else "_" for c in resume.full_name).strip("_") or "resume"
    return f"{base}_Resume.pdf"


@bp.route("/<int:resume_id>/pdf", methods=["POST"])
@student_required
def generate_pdf(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    unsupported = _generate_pdf(resume)
    if unsupported:
        flash("Some characters cannot be shown with the PDF fonts and were replaced with “?”: "
              + " ".join(sorted(unsupported))[:60], "warning")
    if request.form.get("download") == "1":
        # The browser stays on the current page while downloading, so no success flash here
        return redirect(url_for("builder.download", resume_id=resume.id))
    if not unsupported:
        flash("PDF generated.", "success")
    return redirect(safe_referrer(url_for("builder.index")))


@bp.route("/<int:resume_id>/download")
@student_required
def download(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    if not resume.pdf_filename or not os.path.exists(pdf_service.generated_path(resume.pdf_filename)):
        flash("No PDF has been generated for this resume yet.", "warning")
        return redirect(url_for("builder.index"))
    return send_from_directory(current_app.config["GENERATED_FOLDER"], resume.pdf_filename,
                               as_attachment=True, download_name=_download_name(resume),
                               mimetype="application/pdf")


# ---------------------------------------------------------------------------
# Management
# ---------------------------------------------------------------------------
@bp.route("/<int:resume_id>/duplicate", methods=["POST"])
@student_required
def duplicate(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    copy = rbs.duplicate(resume)
    db.session.add(copy)
    db.session.commit()
    flash(f"Created “{copy.title}”.", "success")
    return redirect(url_for("builder.index"))


@bp.route("/<int:resume_id>/delete", methods=["POST"])
@student_required
def delete(resume_id):
    resume = get_owned_or_404(GeneratedResume, resume_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    stored = resume.pdf_filename
    db.session.delete(resume)
    db.session.commit()
    pdf_service.delete_generated(stored)
    flash("Resume deleted.", "info")
    return redirect(url_for("builder.index"))


# ---------------------------------------------------------------------------
# Integration with the AI Resume Analyzer
# ---------------------------------------------------------------------------
@bp.route("/<int:resume_id>/analyze", methods=["POST"])
@student_required
def analyze(resume_id):
    """Generate the PDF, hand it to the Resume Analyzer, and link the result back to the builder."""
    from app.resume.routes import run_analysis

    resume = get_owned_or_404(GeneratedResume, resume_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    if resume.pdf_is_stale or not resume.pdf_filename:
        _generate_pdf(resume)

    # Copy the PDF into the analyzer's private storage (each module manages its own files)
    stored = f"{uuid.uuid4().hex}.pdf"
    shutil.copyfile(pdf_service.generated_path(resume.pdf_filename),
                    os.path.join(current_app.config["UPLOAD_FOLDER"], stored))
    try:
        text = resume_service.extract_text(stored, "pdf")
    except resume_service.ResumeError:
        resume_service.delete_file(stored)
        flash("Your resume needs more content before it can be analysed — add a summary, experience, "
              "education or projects, then try again.", "warning")
        return redirect(url_for("builder.edit", resume_id=resume.id))

    target = resume.analysis_resume
    if target is None:
        target = Resume(user_id=current_user.id, original_filename=_download_name(resume)[:255],
                        stored_filename=stored, file_type="pdf", file_size=0, extracted_text=text)
        db.session.add(target)
    else:
        resume_service.delete_file(target.stored_filename)
        target.stored_filename = stored
        target.extracted_text = text
        target.uploaded_at = utcnow()
    target.file_size = os.path.getsize(os.path.join(current_app.config["UPLOAD_FOLDER"], stored))
    target.word_count = len(text.split())
    target.target_role = resume.target_role
    db.session.flush()
    resume.analysis_resume_id = target.id
    db.session.commit()

    try:
        run_analysis(target)
        flash("Analysis complete. Use “Edit in Resume Builder” to apply the suggestions.", "success")
    except AIServiceError as exc:
        flash(f"The resume was prepared, but AI analysis failed: {exc.message}", "danger")
    return redirect(url_for("resume.view", resume_id=target.id))
