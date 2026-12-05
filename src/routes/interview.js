"use strict";
/** AI Mock Interview: setup, chat, per-answer evaluation, final report, history. */
const { UniqueConstraintError, ForeignKeyConstraintError } = require("sequelize");
const { render, redirect, studentRequired, getOwnedOr404 } = require("../lib/router");
const { EmptyForm, InterviewSetupForm } = require("../forms");

const SUGGESTED_ROLES = ["Python Developer", "Web Developer", "Frontend Developer", "Data Analyst",
  "Software Engineer", "UI/UX Designer", "AI/ML Engineer", "Java Developer", "DevOps Engineer", "QA Engineer"];

module.exports = function interviewRoutes({ router, models, db, ai }) {
  const { route, urlFor } = router;
  const { Interview, InterviewAnswer, InterviewQuestion } = models;

  /** Interview with its questions (in order) and their answers. */
  async function ownedInterview(req) {
    const interview = await getOwnedOr404(Interview, req.params.interview_id, req, {
      include: [{ association: "questions", include: ["answer"] }],
    });
    interview.questions.sort((a, b) => a.question_number - b.question_number);
    return interview;
  }

  /** Average the per-answer criterion scores into interview totals. */
  function computeScores(interview) {
    const answers = interview.questions.filter((q) => q.answer).map((q) => q.answer);
    if (!answers.length) return;
    const avg = (k) => Math.round(answers.reduce((s, a) => s + a[k], 0) / answers.length);
    interview.technical_score = avg("technical_score");
    interview.communication_score = avg("communication_score");
    interview.relevance_score = avg("relevance_score");
    interview.problem_solving_score = avg("problem_solving_score");
    interview.confidence_score = avg("confidence_score");
    interview.overall_score = avg("score");
  }

  /**
   * Compute final scores, then ask the AI for the written report. Scores are saved first so they are
   * never lost; if the report call fails the interview stays in 'awaiting_report' and can be retried.
   */
  async function finalizeInterview(req, interview) {
    computeScores(interview);
    interview.status = Interview.STATUS_AWAITING_REPORT;
    await interview.save();
    const turns = interview.questions.filter((q) => q.answer).map((q) => ({
      question: q.question_text, answer: q.answer.answer_text, score: q.answer.score, feedback: q.answer.feedback || "",
    }));
    const report = await ai.generateInterviewReport(interview.job_role, interview.difficulty, turns, interview.overall_score, req.user.id);
    Object.assign(interview, {
      summary: report.summary, strengths: report.strengths, weaknesses: report.weaknesses,
      improvement_areas: report.improvement_areas, study_topics: report.study_topics,
      status: Interview.STATUS_COMPLETED, completed_at: new Date(),
    });
    await interview.save();
  }

  const history = (req) => Interview.findAll({
    where: { user_id: req.user.id }, order: [["started_at", "DESC"]], include: [{ association: "questions", include: ["answer"] }],
  });

  route(["GET", "POST"], "/interview/", "interview.setup", studentRequired, async (req, res) => {
    const form = new InterviewSetupForm(req);
    if (req.method === "GET" && typeof req.query.role === "string" && req.query.role) form.job_role.data = req.query.role.slice(0, 120);
    const page = async () => render(req, res, "interview/setup.html", {
      form, history: await history(req), roles: SUGGESTED_ROLES, delete_form: new EmptyForm(req),
    });
    if (form.validate_on_submit()) {
      const role = form.job_role.data.trim();
      const total = parseInt(form.total_questions.data, 10);
      let first;
      try {
        first = await ai.generateFirstQuestion(role, form.difficulty.data, total, req.user.skill_names().slice(0, 20), req.user.id);
      } catch (e) {
        if (!(e instanceof ai.AIServiceError)) throw e;
        req.flash(`Could not start the interview: ${e.message}`, "danger");
        return page();
      }
      const interview = await db.sequelize.transaction(async (transaction) => {
        const iv = await Interview.create({ user_id: req.user.id, job_role: role, difficulty: form.difficulty.data, total_questions: total }, { transaction });
        await InterviewQuestion.create({ interview_id: iv.id, question_number: 1, question_text: first.question, question_type: first.type }, { transaction });
        return iv;
      });
      return redirect(res, urlFor("interview.chat", { interview_id: interview.id }));
    }
    return page();
  });

  route("GET", "/interview/:interview_id", "interview.view", studentRequired, async (req, res) => {
    const interview = await getOwnedOr404(Interview, req.params.interview_id, req);
    const target = interview.status === Interview.STATUS_IN_PROGRESS ? "interview.chat" : "interview.results";
    return redirect(res, urlFor(target, { interview_id: interview.id }));
  });

  route("GET", "/interview/:interview_id/chat", "interview.chat", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    if (interview.status !== Interview.STATUS_IN_PROGRESS) return redirect(res, urlFor("interview.results", { interview_id: interview.id }));
    return render(req, res, "interview/chat.html", { interview, current: interview.current_question });
  });

  const jsonError = (res, message, status, retryable = true) => res.status(status).json({ ok: false, error: message, retryable });

  route("POST", "/interview/:interview_id/answer", "interview.answer", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    if (interview.status !== Interview.STATUS_IN_PROGRESS) return jsonError(res, "This interview is already finished.", 409, false);

    const payload = req.body && typeof req.body === "object" && !Array.isArray(req.body) && req.is("application/json") ? req.body : {};
    const text = String(payload.answer ?? "").trim();
    const question = interview.current_question;
    if (!question) return jsonError(res, "There is no open question in this interview.", 409, false);
    if (String(payload.question_id) !== String(question.id)) {
      return jsonError(res, "This question was already answered. Please reload the page.", 409, false);
    }
    if (text.length < 2) return jsonError(res, "Please type an answer before submitting.", 400, false);
    if (text.length > ai.MAX_ANSWER_CHARS) return jsonError(res, `Answers are limited to ${ai.MAX_ANSWER_CHARS} characters.`, 400, false);

    const isLast = question.question_number >= interview.total_questions;
    const hist = interview.questions.filter((q) => q.answer).map((q) => ({ question: q.question_text, answer: q.answer.answer_text }));
    let result;
    try {
      result = await ai.evaluateAnswer(interview.job_role, interview.difficulty, interview.total_questions, hist,
        question.question_text, text, isLast ? null : question.question_number + 1, req.user.id);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      return jsonError(res, e.message, 503, e.retryable);
    }

    const ev = result.evaluation;
    let nextQ = null;
    try {
      await db.sequelize.transaction(async (transaction) => {
        await InterviewAnswer.create({
          question_id: question.id, answer_text: text, score: ev.score, technical_score: ev.technical,
          communication_score: ev.communication, relevance_score: ev.relevance, problem_solving_score: ev.problem_solving,
          confidence_score: ev.confidence, feedback: ev.feedback, strengths: ev.strengths, improvements: ev.improvements,
        }, { transaction });
        if (!isLast) {
          const nq = result.next_question;
          nextQ = await InterviewQuestion.create({
            interview_id: interview.id, question_number: question.question_number + 1, question_text: nq.question, question_type: nq.type,
          }, { transaction });
        }
      });
    } catch (e) {
      // answered or finished concurrently (e.g. in another tab)
      if (!(e instanceof UniqueConstraintError || e instanceof ForeignKeyConstraintError)) throw e;
      return jsonError(res, "This question was already answered in another tab. Please reload the page.", 409, false);
    }

    const response = {
      ok: true,
      evaluation: ev,
      progress: { answered: question.question_number, total: interview.total_questions },
      next_question: null,
      completed: isLast,
      report_error: null,
      results_url: urlFor("interview.results", { interview_id: interview.id }),
    };
    if (nextQ) {
      response.next_question = { id: nextQ.id, number: nextQ.question_number, text: nextQ.question_text, type: nextQ.question_type };
    } else {
      const fresh = await ownedInterview(req);
      try {
        await finalizeInterview(req, fresh);
      } catch (e) {
        if (!(e instanceof ai.AIServiceError)) throw e;
        response.report_error = e.message;
      }
    }
    return res.json(response);
  });

  route("POST", "/interview/:interview_id/finalize", "interview.finalize", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    if (interview.status === Interview.STATUS_IN_PROGRESS && interview.answered_count === 0) {
      req.flash("Answer at least one question before finishing the interview.", "warning");
      return redirect(res, urlFor("interview.chat", { interview_id: interview.id }));
    }
    if (interview.status !== Interview.STATUS_COMPLETED) {
      // "Finish early": unanswered questions are removed so scores reflect answered ones only
      for (const q of interview.questions.filter((x) => !x.answer)) await q.destroy();
      interview.questions = interview.questions.filter((x) => x.answer);
      interview.total_questions = interview.questions.length;
      try {
        await finalizeInterview(req, interview);
        req.flash("Your interview report is ready.", "success");
      } catch (e) {
        if (!(e instanceof ai.AIServiceError)) throw e;
        req.flash(`Scores were saved, but the written report failed: ${e.message}`, "danger");
      }
    }
    return redirect(res, urlFor("interview.results", { interview_id: interview.id }));
  });

  route("GET", "/interview/:interview_id/results", "interview.results", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    if (interview.status === Interview.STATUS_IN_PROGRESS) return redirect(res, urlFor("interview.chat", { interview_id: interview.id }));
    const criteria = {
      "Technical knowledge": interview.technical_score,
      Communication: interview.communication_score,
      Relevance: interview.relevance_score,
      "Problem solving": interview.problem_solving_score,
      "Confidence (from wording)": interview.confidence_score,
    };
    return render(req, res, "interview/result.html", { interview, criteria, weights: ai.INTERVIEW_WEIGHTS, action_form: new EmptyForm(req) });
  });

  route("POST", "/interview/:interview_id/delete", "interview.delete", studentRequired, async (req, res) => {
    const interview = await getOwnedOr404(Interview, req.params.interview_id, req);
    await interview.destroy();
    req.flash("Interview deleted.", "info");
    return redirect(res, urlFor("interview.setup"));
  });
};
