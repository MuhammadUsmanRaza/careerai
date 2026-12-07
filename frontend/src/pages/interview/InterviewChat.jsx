import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { ErrorState, PageLoader } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { capitalize } from "../../lib/format";
import Feedback, { evaluationToAnswer } from "./Feedback";

function AiBubble({ meta, icon = "robot", children }) {
  return (
    <div className="msg ai"><div className="avatar"><i className={`bi bi-${icon}`} /></div>
      <div>{meta && <div className="meta">{meta}</div>}<div className="bubble">{children}</div></div></div>
  );
}

function UserBubble({ initials, text }) {
  return (
    <div className="msg user"><div className="avatar">{initials}</div>
      <div><div className="meta text-end">Your answer</div><div className="bubble">{text}</div></div></div>
  );
}

/**
 * Interactive mock interview. Answers go to POST /api/interviews/:id/answer; the server calls the AI,
 * stores the evaluation and returns the next question. No API key ever reaches the browser.
 */
export default function InterviewChat() {
  const { id } = useParams();
  const { user } = useAuth();
  const { notify, withLoading } = useUi();
  const navigate = useNavigate();
  const { data, error, loading } = useApi(`/interviews/${id}`);
  const [interview, setInterview] = useState(null);
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(null);      // the answer being evaluated
  const [chatError, setChatError] = useState("");
  const [done, setDone] = useState(null);            // {reportError} once the last answer is in
  const chatRef = useRef(null);
  const inputRef = useRef(null);
  usePageTitle(interview ? `Interview · ${interview.job_role}` : "Mock Interview", "Mock Interview");

  useEffect(() => { if (data) setInterview(data.interview); }, [data]);
  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [interview, pending, done]);

  if (loading || (data && !interview)) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  if (interview.status !== "in_progress" && !done) return <Navigate to={`/interview/${id}/results`} replace />;

  const maxChars = data.max_answer_chars;
  const current = interview.questions.find((q) => !q.answer) || null;
  const answered = interview.questions.filter((q) => q.answer);
  const avg = answered.length ? Math.round(answered.reduce((s, q) => s + q.answer.score, 0) / answered.length) : "—";
  const canAnswer = Boolean(current) && !pending && !done;

  const submit = async (e) => {
    e.preventDefault();
    const text = answer.trim();
    if (!canAnswer) return;
    if (text.length < 2) { setChatError("Please type an answer before submitting."); return; }
    setChatError("");
    setPending(text);
    try {
      const res = await api.post(`/interviews/${id}/answer`, { question_id: current.id, answer: text });
      setAnswer("");
      setInterview((iv) => {
        const questions = iv.questions.map((q) => (q.id === current.id ? { ...q, answer: evaluationToAnswer(text, res.evaluation) } : q));
        if (res.next_question) {
          const n = res.next_question;
          questions.push({ id: n.id, question_number: n.number, question_text: n.text, question_type: n.type, answer: null });
        }
        return { ...iv, questions };
      });
      if (res.completed) {
        setDone({ reportError: res.report_error });
        if (!res.report_error) setTimeout(() => navigate(`/interview/${id}/results`), 2500);
      } else {
        setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
      }
    } catch (err) {
      // nothing was saved — the answer stays in the box so the student can resend it
      setChatError(err.message + (err.retryable ? " Your answer is still in the box — press Submit to retry." : ""));
      if (err.status === 409) setTimeout(() => window.location.reload(), 2000);
    } finally {
      setPending(null);
    }
  };

  const finishEarly = async () => {
    if (!window.confirm("Finish now? Unanswered questions will be skipped and your report will be based on answered questions only.")) return;
    try {
      const res = await withLoading("Generating your interview report…", () => api.post(`/interviews/${id}/finalize`));
      if (res.warning) notify(res.warning, "danger"); else notify(res.message, "success");
      navigate(`/interview/${id}/results`);
    } catch (err) { notify(err.message, "danger"); }
  };

  const shownNumber = current ? current.question_number : interview.total_questions;

  return (
    <>
      <h1 className="visually-hidden">Mock interview: {interview.job_role}</h1>
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="card chat-card">
            <div className="card-header d-flex align-items-center gap-2 flex-wrap">
              <span className="icon-badge purple" style={{ width: 38, height: 38 }}><i className="bi bi-robot" /></span>
              <div className="me-auto">
                <div className="fw-bold">{interview.job_role}</div>
                <div className="small text-muted fw-normal">{interview.difficulty} difficulty</div>
              </div>
              <span className="badge bg-light text-dark">Question {shownNumber} of {interview.total_questions}</span>
            </div>
            <div className="chat-window" ref={chatRef} aria-live="polite" tabIndex={0} role="log" aria-label="Interview conversation">
              <AiBubble>
                Hello {user.first_name}! Welcome to your {interview.difficulty.toLowerCase()} interview for the <strong>{interview.job_role}</strong> role.
                Answer each question as you would in a real interview — be specific and use examples.
              </AiBubble>
              {interview.questions.map((q) => (
                <div key={q.id}>
                  <AiBubble meta={`Question ${q.question_number} · ${capitalize(q.question_type)}`}>{q.question_text}</AiBubble>
                  {q.answer && <><UserBubble initials={user.initials} text={q.answer.answer_text} /><Feedback answer={q.answer} /></>}
                </div>
              ))}
              {pending && (
                <>
                  <UserBubble initials={user.initials} text={pending} />
                  <AiBubble>
                    <span className="typing"><span /><span /><span /></span>
                    <span className="small text-muted ms-2">Evaluating your answer…</span>
                  </AiBubble>
                </>
              )}
              {done && (
                <AiBubble icon="trophy">
                  {done.reportError
                    ? `Your scores are saved, but the written report could not be generated (${done.reportError}). You can retry from the results page.`
                    : "Interview complete! Your final performance report is ready."}
                  <div className="mt-2"><Link className="btn btn-primary btn-sm" to={`/interview/${id}/results`}>View results</Link></div>
                </AiBubble>
              )}
            </div>
            <div className="chat-input">
              {chatError && <div className="alert alert-danger py-2 small mb-2" role="alert">{chatError}</div>}
              <form onSubmit={submit} autoComplete="off">
                <textarea ref={inputRef} className="form-control mb-2" rows={3} maxLength={maxChars} autoFocus
                          placeholder="Type your answer… (Ctrl + Enter to send)" aria-label="Your answer"
                          value={answer} disabled={!canAnswer} onChange={(e) => setAnswer(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }} />
                <div className="d-flex justify-content-between align-items-center gap-2">
                  <span className="small text-muted">{answer.length}/{maxChars}</span>
                  <button type="submit" className="btn btn-primary" disabled={!canAnswer}>
                    <i className="bi bi-send me-1" /><span>{pending ? "Evaluating…" : "Submit answer"}</span></button>
                </div>
              </form>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card mb-4">
            <div className="card-body">
              <div className="small-caps mb-2">Progress</div>
              <div className="progress mb-2" style={{ height: 10 }}>
                <div className="progress-bar" style={{ width: `${Math.round((100 * answered.length) / interview.total_questions)}%` }} />
              </div>
              <div className="small text-muted">{answered.length} of {interview.total_questions} answered</div>
              <hr />
              <div className="small-caps mb-2">Running average</div>
              <div className="display-6 fw-bold">{avg}</div>
            </div>
          </div>
          <div className="card">
            <div className="card-body">
              <div className="small-caps mb-2">Tips</div>
              <ul className="list-check tip small mb-3">
                <li>Use the STAR method (Situation, Task, Action, Result) for behavioural questions.</li>
                <li>Explain your reasoning, not just the final answer.</li>
                <li>Give a concrete example from a project or course.</li>
              </ul>
              <button type="button" className="btn btn-light w-100" disabled={answered.length === 0 || Boolean(pending) || Boolean(done)} onClick={finishEarly}>
                <i className="bi bi-flag me-1" />Finish interview early</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
