import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import Chart from "../../components/Chart";
import { usePageTitle } from "../../components/layout/PageContext";
import { BulletList, DateTime, ErrorState, PageHeader, PageLoader, ScoreBar, ScoreRing } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { scoreClass, truncate, withQuery } from "../../lib/format";
import Feedback from "./Feedback";

export default function InterviewResults() {
  usePageTitle("Interview Results");
  const { id } = useParams();
  const { notify, withLoading } = useUi();
  const { data, error, loading, reload } = useApi(`/interviews/${id}`);
  const [open, setOpen] = useState(0);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const iv = data.interview;
  if (iv.status === "in_progress") return <Navigate to={`/interview/${id}/chat`} replace />;

  const criteria = [["Technical knowledge", iv.technical_score], ["Communication", iv.communication_score], ["Relevance", iv.relevance_score],
    ["Problem solving", iv.problem_solving_score], ["Confidence (from wording)", iv.confidence_score]];

  const generateReport = async () => {
    try {
      const res = await withLoading("Generating your interview report…", () => api.post(`/interviews/${id}/finalize`));
      if (res.warning) notify(res.warning, "danger"); else notify(res.message, "success");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title={iv.job_role}
        subtitle={<>{iv.difficulty} difficulty · {iv.questions.length} questions · <DateTime value={iv.started_at} /></>}>
        <Link to={withQuery("/interview", { role: iv.job_role })} className="btn btn-primary"><i className="bi bi-arrow-repeat me-1" />Practise again</Link>
        <Link to="/interview" className="btn btn-light">History</Link>
      </PageHeader>

      {iv.status === "awaiting_report" && (
        <div className="alert alert-warning d-flex flex-wrap align-items-center gap-3">
          <div className="flex-grow-1"><i className="bi bi-exclamation-triangle me-1" />Your scores are saved, but the AI written report has not been generated yet.</div>
          <button type="button" className="btn btn-warning btn-sm" onClick={generateReport}>Generate report</button>
        </div>
      )}

      <div className="row g-4 mb-4">
        <div className="col-lg-4">
          <div className="card h-100"><div className="card-body text-center p-4">
            <div className="small-caps mb-3">Overall score</div>
            <ScoreRing score={iv.overall_score} />
            <p className="small text-muted mt-3 mb-0">Average of the weighted per-answer scores.<br />
              Weights: technical 30%, relevance 25%, problem solving 20%, communication 15%, confidence 10%.</p>
          </div></div>
        </div>
        <div className="col-lg-4">
          <div className="card h-100"><div className="card-header"><i className="bi bi-bar-chart me-2 text-primary" />Criteria breakdown</div>
            <div className="card-body">{criteria.map(([l, v]) => <ScoreBar key={l} label={l} value={v} />)}
              <p className="small text-muted mb-0">Confidence is inferred only from the wording of typed answers.</p></div></div>
        </div>
        <div className="col-lg-4">
          <div className="card h-100"><div className="card-header"><i className="bi bi-radar me-2 text-purple" />Skill profile</div>
            <div className="card-body">
              <Chart type="radar" labels={["Technical", "Communication", "Relevance", "Problem solving", "Confidence"]}
                     values={[iv.technical_score, iv.communication_score, iv.relevance_score, iv.problem_solving_score, iv.confidence_score]}
                     label="Score" ariaLabel="Criteria radar chart" />
            </div></div>
        </div>
      </div>

      {iv.summary && (
        <>
          <div className="card mb-4"><div className="card-header"><i className="bi bi-journal-text me-2 text-primary" />Interview summary</div>
            <div className="card-body"><p className="mb-0">{iv.summary}</p></div></div>
          <div className="row g-4 mb-4">
            <div className="col-md-6 col-xl-3"><div className="card h-100"><div className="card-header"><i className="bi bi-hand-thumbs-up me-2 text-success" />Strengths</div>
              <div className="card-body"><BulletList items={iv.strengths} kind="good" /></div></div></div>
            <div className="col-md-6 col-xl-3"><div className="card h-100"><div className="card-header"><i className="bi bi-exclamation-triangle me-2 text-danger" />Weaknesses</div>
              <div className="card-body"><BulletList items={iv.weaknesses} kind="bad" /></div></div></div>
            <div className="col-md-6 col-xl-3"><div className="card h-100"><div className="card-header"><i className="bi bi-arrow-up-right-circle me-2 text-warning" />Areas to improve</div>
              <div className="card-body"><BulletList items={iv.improvement_areas} kind="tip" /></div></div></div>
            <div className="col-md-6 col-xl-3"><div className="card h-100"><div className="card-header"><i className="bi bi-book me-2 text-primary" />Topics to study</div>
              <div className="card-body">
                {(iv.study_topics || []).length ? iv.study_topics.map((t) => <span key={t} className="chip chip-primary">{t}</span>) : <p className="small text-muted mb-0">None.</p>}
                {(iv.study_topics || []).length > 0 && (
                  <div className="mt-2"><Link className="btn btn-soft btn-sm" to={withQuery("/career/roadmaps", { role: iv.job_role, skills: iv.study_topics.join(", ") })}>
                    <i className="bi bi-signpost-split me-1" />Build a study roadmap</Link></div>
                )}
              </div></div></div>
          </div>
        </>
      )}

      <div className="card">
        <div className="card-header"><i className="bi bi-chat-left-text me-2 text-primary" />Question-by-question review</div>
        <div className="card-body">
          <div className="accordion">
            {iv.questions.map((q, i) => (
              <div className="accordion-item" key={q.id}>
                <h2 className="accordion-header">
                  <button className={`accordion-button ${open === i ? "" : "collapsed"}`} type="button" aria-expanded={open === i}
                          onClick={() => setOpen(open === i ? -1 : i)}>
                    <span className="me-2 fw-bold">Q{q.question_number}</span>
                    <span className="text-truncate me-3">{truncate(q.question_text, 90)}</span>
                    {q.answer && <span className={`badge bg-${scoreClass(q.answer.score)} ms-auto me-2`}>{q.answer.score}</span>}
                  </button>
                </h2>
                <div className={`accordion-collapse collapse ${open === i ? "show" : ""}`}>
                  <div className="accordion-body">
                    <p className="fw-semibold">{q.question_text}</p>
                    {q.answer ? (
                      <>
                        <div className="small-caps mb-1">Your answer</div>
                        <p className="bg-light rounded-3 p-3" style={{ whiteSpace: "pre-wrap" }}>{q.answer.answer_text}</p>
                        <Feedback answer={q.answer} />
                      </>
                    ) : <p className="text-muted small">Not answered.</p>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
