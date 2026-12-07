"use strict";
/** AI Mock Interview API: setup, chat, per-answer evaluation, final report, history. */
const { UniqueConstraintError, ForeignKeyConstraintError } = require("sequelize");
const { studentRequired, getOwnedOr404 } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { InterviewSetupForm } = require("../schemas");
const serialize = require("../lib/serialize");

const SUGGESTED_ROLES = ["Python Developer", "Web Developer", "Frontend Developer", "Data Analyst",
  "Software Engineer", "UI/UX Designer", "AI/ML Engineer", "Java Developer", "DevOps Engineer", "QA Engineer"];

module.exports = function interviewRoutes({ router, models, db, ai }) {
  const { route } = router;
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

  route("GET", "/api/interviews", studentRequired, async (req, res) => {
    const history = await Interview.findAll({
      where: { user_id: req.user.id }, order: [["started_at", "DESC"]], include: [{ association: "questions", include: ["answer"] }],
    });
    return res.json({ ok: true, history: history.map((i) => serialize.interview(i)), roles: SUGGESTED_ROLES });
  });

  route("POST", "/api/interviews", studentRequired, async (req, res) => {
    const form = new InterviewSetupForm(req).check();
    const role = form.job_role.data.trim();
    const total = parseInt(form.total_questions.data, 10);
    let first;
    try {
      first = await ai.generateFirstQuestion(role, form.difficulty.data, total, req.user.skill_names().slice(0, 20), req.user.id);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw new HttpError(503, `Could not start the interview: ${e.message}`, { retryable: e.retryable });
    }
    const interview = await db.sequelize.transaction(async (transaction) => {
      const iv = await Interview.create({ user_id: req.user.id, job_role: role, difficulty: form.difficulty.data, total_questions: total }, { transaction });
      await InterviewQuestion.create({ interview_id: iv.id, question_number: 1, question_text: first.question, question_type: first.type }, { transaction });
      return iv;
    });
    return res.status(201).json({ ok: true, id: interview.id });
  });

  route("GET", "/api/interviews/:interview_id", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    return res.json({
      ok: true,
      interview: serialize.interview(interview, { withQuestions: true }),
      weights: ai.INTERVIEW_WEIGHTS,
      max_answer_chars: ai.MAX_ANSWER_CHARS,
    });
  });

  route("POST", "/api/interviews/:interview_id/answer", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    const conflict = (message) => new HttpError(409, message, { retryable: false });
    if (interview.status !== Interview.STATUS_IN_PROGRESS) throw conflict("This interview is already finished.");

    const payload = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const text = String(payload.answer ?? "").trim();
    const question = interview.current_question;
    if (!question) throw conflict("There is no open question in this interview.");
    if (String(payload.question_id) !== String(question.id)) throw conflict("This question was already answered. Please reload the page.");
    if (text.length < 2) throw new HttpError(400, "Please type an answer before submitting.", { retryable: false });
    if (text.length > ai.MAX_ANSWER_CHARS) throw new HttpError(400, `Answers are limited to ${ai.MAX_ANSWER_CHARS} characters.`, { retryable: false });

    const isLast = question.question_number >= interview.total_questions;
    const hist = interview.questions.filter((q) => q.answer).map((q) => ({ question: q.question_text, answer: q.answer.answer_text }));
    let result;
    try {
      result = await ai.evaluateAnswer(interview.job_role, interview.difficulty, interview.total_questions, hist,
        question.question_text, text, isLast ? null : question.question_number + 1, req.user.id);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw new HttpError(503, e.message, { retryable: e.retryable });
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
      throw conflict("This question was already answered in another tab. Please reload the page.");
    }

    const response = {
      ok: true,
      evaluation: ev,
      progress: { answered: question.question_number, total: interview.total_questions },
      next_question: null,
      completed: isLast,
      report_error: null,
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

  route("POST", "/api/interviews/:interview_id/finalize", studentRequired, async (req, res) => {
    const interview = await ownedInterview(req);
    if (interview.status === Interview.STATUS_IN_PROGRESS && interview.answered_count === 0) {
      throw new HttpError(409, "Answer at least one question before finishing the interview.");
    }
    if (interview.status === Interview.STATUS_COMPLETED) return res.json({ ok: true, message: "Your interview report is ready." });
    // "Finish early": unanswered questions are removed so scores reflect answered ones only
    for (const q of interview.questions.filter((x) => !x.answer)) await q.destroy();
    interview.questions = interview.questions.filter((x) => x.answer);
    interview.total_questions = interview.questions.length;
    try {
      await finalizeInterview(req, interview);
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      return res.json({ ok: true, warning: `Scores were saved, but the written report failed: ${e.message}` });
    }
    return res.json({ ok: true, message: "Your interview report is ready." });
  });

  route("DELETE", "/api/interviews/:interview_id", studentRequired, async (req, res) => {
    const interview = await getOwnedOr404(Interview, req.params.interview_id, req);
    await interview.destroy();
    return res.json({ ok: true, message: "Interview deleted." });
  });
};
