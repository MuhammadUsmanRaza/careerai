"""AI Mock Interview: setup, chat, per-answer evaluation, final report, history."""
from flask import abort, flash, jsonify, redirect, render_template, request, url_for
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from app.decorators import get_owned_or_404, student_required
from app.forms import EmptyForm, InterviewSetupForm
from app.interview import bp
from app.models import Interview, InterviewAnswer, InterviewQuestion, utcnow
from app.services import ai_service
from app.services.ai_service import INTERVIEW_WEIGHTS, AIServiceError
from extensions import db

SUGGESTED_ROLES = ["Python Developer", "Web Developer", "Frontend Developer", "Data Analyst",
                   "Software Engineer", "UI/UX Designer", "AI/ML Engineer", "Java Developer",
                   "DevOps Engineer", "QA Engineer"]
CRITERIA = [k for k in INTERVIEW_WEIGHTS]


def compute_scores(interview):
    """Average the per-answer criterion scores (stored in MySQL) into interview totals."""
    answers = [q.answer for q in interview.questions if q.answer is not None]
    if not answers:
        return
    n = len(answers)
    interview.technical_score = round(sum(a.technical_score for a in answers) / n)
    interview.communication_score = round(sum(a.communication_score for a in answers) / n)
    interview.relevance_score = round(sum(a.relevance_score for a in answers) / n)
    interview.problem_solving_score = round(sum(a.problem_solving_score for a in answers) / n)
    interview.confidence_score = round(sum(a.confidence_score for a in answers) / n)
    interview.overall_score = round(sum(a.score for a in answers) / n)


def finalize_interview(interview):
    """Compute final scores, then ask the AI for the written report.

    Scores are saved first so they are never lost; if the report call fails the
    interview stays in 'awaiting_report' and the user can retry.
    """
    compute_scores(interview)
    interview.status = Interview.STATUS_AWAITING_REPORT
    db.session.commit()
    turns = [{"question": q.question_text, "answer": q.answer.answer_text, "score": q.answer.score,
              "feedback": q.answer.feedback or ""} for q in interview.questions if q.answer]
    report = ai_service.generate_interview_report(interview.job_role, interview.difficulty, turns,
                                                  interview.overall_score, user_id=current_user.id)
    interview.summary = report["summary"]
    interview.strengths = report["strengths"]
    interview.weaknesses = report["weaknesses"]
    interview.improvement_areas = report["improvement_areas"]
    interview.study_topics = report["study_topics"]
    interview.status = Interview.STATUS_COMPLETED
    interview.completed_at = utcnow()
    db.session.commit()


@bp.route("/", methods=["GET", "POST"])
@student_required
def setup():
    form = InterviewSetupForm()
    if request.method == "GET" and request.args.get("role"):
        form.job_role.data = request.args.get("role")[:120]
    if form.validate_on_submit():
        role = form.job_role.data.strip()
        total = int(form.total_questions.data)
        try:
            first = ai_service.generate_first_question(role, form.difficulty.data, total,
                                                       skills=current_user.skill_names()[:20],
                                                       user_id=current_user.id)
        except AIServiceError as exc:
            flash(f"Could not start the interview: {exc.message}", "danger")
            return render_template("interview/setup.html", form=form, history=_history(),
                                   roles=SUGGESTED_ROLES, delete_form=EmptyForm())
        interview = Interview(user_id=current_user.id, job_role=role, difficulty=form.difficulty.data,
                              total_questions=total)
        interview.questions.append(InterviewQuestion(question_number=1, question_text=first["question"],
                                                     question_type=first["type"]))
        db.session.add(interview)
        db.session.commit()
        return redirect(url_for("interview.chat", interview_id=interview.id))
    return render_template("interview/setup.html", form=form, history=_history(), roles=SUGGESTED_ROLES,
                           delete_form=EmptyForm())


def _history():
    return Interview.query.filter_by(user_id=current_user.id).order_by(Interview.started_at.desc()).all()


@bp.route("/<int:interview_id>")
@student_required
def view(interview_id):
    interview = get_owned_or_404(Interview, interview_id)
    if interview.status == Interview.STATUS_IN_PROGRESS:
        return redirect(url_for("interview.chat", interview_id=interview.id))
    return redirect(url_for("interview.results", interview_id=interview.id))


@bp.route("/<int:interview_id>/chat")
@student_required
def chat(interview_id):
    interview = get_owned_or_404(Interview, interview_id)
    if interview.status != Interview.STATUS_IN_PROGRESS:
        return redirect(url_for("interview.results", interview_id=interview.id))
    return render_template("interview/chat.html", interview=interview, current=interview.current_question)


def _json_error(message, status, retryable=True):
    return jsonify(ok=False, error=message, retryable=retryable), status


@bp.route("/<int:interview_id>/answer", methods=["POST"])
@student_required
def answer(interview_id):
    interview = get_owned_or_404(Interview, interview_id)
    if interview.status != Interview.STATUS_IN_PROGRESS:
        return _json_error("This interview is already finished.", 409, retryable=False)

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):  # e.g. a JSON list or string sent by a modified client
        payload = {}
    text = str(payload.get("answer", "")).strip()
    question = interview.current_question
    if question is None:
        return _json_error("There is no open question in this interview.", 409, retryable=False)
    if str(payload.get("question_id")) != str(question.id):
        return _json_error("This question was already answered. Please reload the page.", 409, retryable=False)
    if len(text) < 2:
        return _json_error("Please type an answer before submitting.", 400, retryable=False)
    if len(text) > ai_service.MAX_ANSWER_CHARS:
        return _json_error(f"Answers are limited to {ai_service.MAX_ANSWER_CHARS} characters.", 400,
                           retryable=False)

    is_last = question.question_number >= interview.total_questions
    history = [{"question": q.question_text, "answer": q.answer.answer_text}
               for q in interview.questions if q.answer is not None]
    try:
        result = ai_service.evaluate_answer(
            interview.job_role, interview.difficulty, interview.total_questions, history,
            question.question_text, text,
            next_number=None if is_last else question.question_number + 1,
            user_id=current_user.id)
    except AIServiceError as exc:
        return _json_error(exc.message, 503, retryable=exc.retryable)

    ev = result["evaluation"]
    # Plain values captured up front: if another request committed meanwhile, touching expired ORM
    # attributes would trigger an autoflush of our pending (duplicate) answer outside the guard below.
    qid, qnum, iid = question.id, question.question_number, interview.id
    next_q = None
    try:
        with db.session.no_autoflush:
            db.session.add(InterviewAnswer(
                question_id=qid, answer_text=text, score=ev["score"],
                technical_score=ev["technical"], communication_score=ev["communication"],
                relevance_score=ev["relevance"], problem_solving_score=ev["problem_solving"],
                confidence_score=ev["confidence"], feedback=ev["feedback"],
                strengths=ev["strengths"], improvements=ev["improvements"]))
            if not is_last:
                nq = result["next_question"]
                next_q = InterviewQuestion(interview_id=iid, question_number=qnum + 1,
                                           question_text=nq["question"], question_type=nq["type"])
                db.session.add(next_q)
        db.session.commit()
    except IntegrityError:  # answered concurrently (e.g. in another tab)
        db.session.rollback()
        return _json_error("This question was already answered in another tab. Please reload the page.", 409,
                           retryable=False)

    response = {
        "ok": True,
        "evaluation": ev,
        "progress": {"answered": qnum, "total": interview.total_questions},
        "next_question": None,
        "completed": is_last,
        "report_error": None,
        "results_url": url_for("interview.results", interview_id=iid),
    }
    if next_q is not None:
        response["next_question"] = {"id": next_q.id, "number": next_q.question_number,
                                     "text": next_q.question_text, "type": next_q.question_type}
    else:
        db.session.refresh(interview)
        try:
            finalize_interview(interview)
        except AIServiceError as exc:
            response["report_error"] = exc.message
    return jsonify(response)


@bp.route("/<int:interview_id>/finalize", methods=["POST"])
@student_required
def finalize(interview_id):
    interview = get_owned_or_404(Interview, interview_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    if interview.status == Interview.STATUS_IN_PROGRESS and interview.answered_count == 0:
        flash("Answer at least one question before finishing the interview.", "warning")
        return redirect(url_for("interview.chat", interview_id=interview.id))
    if interview.status != Interview.STATUS_COMPLETED:
        # Allows "finish early": unanswered questions are removed so scores reflect answered ones only
        for q in list(interview.questions):
            if q.answer is None:
                interview.questions.remove(q)
        interview.total_questions = len(interview.questions)
        try:
            finalize_interview(interview)
            flash("Your interview report is ready.", "success")
        except AIServiceError as exc:
            flash(f"Scores were saved, but the written report failed: {exc.message}", "danger")
    return redirect(url_for("interview.results", interview_id=interview.id))


@bp.route("/<int:interview_id>/results")
@student_required
def results(interview_id):
    interview = get_owned_or_404(Interview, interview_id)
    if interview.status == Interview.STATUS_IN_PROGRESS:
        return redirect(url_for("interview.chat", interview_id=interview.id))
    criteria = {
        "Technical knowledge": interview.technical_score,
        "Communication": interview.communication_score,
        "Relevance": interview.relevance_score,
        "Problem solving": interview.problem_solving_score,
        "Confidence (from wording)": interview.confidence_score,
    }
    return render_template("interview/result.html", interview=interview, criteria=criteria,
                           weights=INTERVIEW_WEIGHTS, action_form=EmptyForm())


@bp.route("/<int:interview_id>/delete", methods=["POST"])
@student_required
def delete(interview_id):
    interview = get_owned_or_404(Interview, interview_id)
    if not EmptyForm().validate_on_submit():
        abort(400)
    db.session.delete(interview)
    db.session.commit()
    flash("Interview deleted.", "info")
    return redirect(url_for("interview.setup"))
