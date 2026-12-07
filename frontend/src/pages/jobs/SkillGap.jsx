import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Chart from "../../components/Chart";
import { usePageTitle } from "../../components/layout/PageContext";
import { EmptyState, ErrorState, PageHeader, PageLoader, ResourceLinks, ScoreRing } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { withQuery } from "../../lib/format";

export default function SkillGap() {
  usePageTitle("Skill Gap Analyzer");
  const [params, setParams] = useSearchParams();
  const jobId = params.get("job_id") || "";
  const { data, error, loading } = useApi("/jobs/skill-gap", { job_id: jobId });
  const [choice, setChoice] = useState(jobId);
  useEffect(() => setChoice(jobId), [jobId]);

  const onSubmit = (e) => {
    e.preventDefault();
    if (choice) setParams({ job_id: choice });
  };

  if (error) return <ErrorState error={error} />;
  const analysis = data && data.analysis;
  const m = analysis && analysis.match;

  return (
    <>
      <PageHeader title="Compare your skills with a job" subtitle="See which skills you already have, which are missing and what to learn first." />
      <form className="card mb-4" onSubmit={onSubmit}>
        <div className="card-body row g-2 align-items-end">
          <div className="col-md-9">
            <label className="form-label" htmlFor="job_id">Target job</label>
            <select className="form-select" id="job_id" required value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Select a job listing…</option>
              {(data ? data.jobs : []).map((j) => <option key={j.id} value={j.id}>{j.title} — {j.company}</option>)}
            </select>
          </div>
          <div className="col-md-3 d-grid"><button className="btn btn-primary"><i className="bi bi-bar-chart-steps me-1" />Analyse gap</button></div>
        </div>
      </form>

      {loading ? <PageLoader /> : analysis ? (
        <>
          <div className="row g-4 mb-4">
            <div className="col-lg-4">
              <div className="card h-100"><div className="card-body text-center p-4">
                <div className="small-caps mb-3">Skill match</div>
                <ScoreRing score={m.percent} label="match %" />
                <div className="row text-center mt-4">
                  <div className="col"><div className="fs-4 fw-bold text-success">{m.matched.length}</div><div className="small text-muted">Have</div></div>
                  <div className="col"><div className="fs-4 fw-bold text-danger">{m.missing.length}</div><div className="small text-muted">Missing</div></div>
                  <div className="col"><div className="fs-4 fw-bold text-warning">{analysis.required_missing}</div><div className="small text-muted">Required gaps</div></div>
                </div>
              </div></div>
            </div>
            <div className="col-lg-8">
              <div className="card h-100"><div className="card-header">Skill comparison · {data.selected.title}</div>
                <div className="card-body">
                  <Chart type="doughnut" labels={["Skills you have", "Missing (required)", "Missing (preferred)"]}
                         values={[m.matched.length, analysis.required_missing, m.missing.length - analysis.required_missing]}
                         colors={["#34d399", "#fb7185", "#fbbf24"]} ariaLabel="Skills you have versus missing" />
                </div></div>
            </div>
          </div>
          <div className="row g-4">
            <div className="col-lg-5">
              <div className="card mb-4"><div className="card-header"><i className="bi bi-check-circle me-2 text-success" />Existing skills</div>
                <div className="card-body">{m.matched.length ? m.matched.map((s) => <span key={s.name} className="chip chip-success">{s.name}</span>)
                  : <p className="small text-muted mb-0">None of the job's skills yet.</p>}</div></div>
              <div className="card"><div className="card-header"><i className="bi bi-person-badge me-2 text-primary" />All your skills</div>
                <div className="card-body">{data.user_skills.length ? data.user_skills.map((s) => <span key={s.id} className="chip">{s.name}</span>)
                  : <Link to="/profile#skills">Add skills to your profile</Link>}</div></div>
            </div>
            <div className="col-lg-7">
              <div className="card"><div className="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span><i className="bi bi-mortarboard me-2 text-warning" />Recommended skills to learn</span>
                {analysis.learn.length > 0 && (
                  <Link className="btn btn-primary btn-sm" to={withQuery("/career/roadmaps", { role: data.selected.title, skills: analysis.learn.map((l) => l.skill).join(", ") })}>
                    <i className="bi bi-signpost-split me-1" />Generate roadmap</Link>
                )}</div>
                <div className="card-body">
                  {analysis.learn.length ? analysis.learn.map((l, i) => (
                    <div key={l.skill} className={`d-flex gap-3 py-2 ${i ? "border-top" : ""}`}>
                      <span className={`badge ${l.importance === "required" ? "bg-danger" : "bg-secondary"} align-self-start mt-1`}>{i + 1}</span>
                      <div><div className="fw-semibold">{l.skill} <span className="small text-muted fw-normal">· {l.importance}</span></div>
                        <div className="mt-1">{l.resources.length ? <ResourceLinks resources={l.resources} /> : <span className="small text-muted">No catalogue resource yet.</span>}</div></div>
                    </div>
                  )) : <EmptyState icon="trophy text-success">You have every skill this job lists!</EmptyState>}
                </div></div>
            </div>
          </div>
        </>
      ) : (
        <div className="card"><EmptyState icon="bar-chart-steps" className="py-5">Select a job above to analyse your skill gap.</EmptyState></div>
      )}
    </>
  );
}
