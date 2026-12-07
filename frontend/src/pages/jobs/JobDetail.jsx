import { Link, useParams } from "react-router-dom";
import { usePageTitle } from "../../components/layout/PageContext";
import { ErrorState, PageHeader, PageLoader, ScoreRing } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { withQuery } from "../../lib/format";

function SkillRow({ skill, weights, have }) {
  return (
    <tr>
      <td className="fw-semibold">{skill.name}</td><td className="text-capitalize">{skill.importance}</td><td>{weights[skill.importance]}</td>
      <td>{have
        ? <span className="chip chip-success mb-0"><i className="bi bi-check-lg" />You have it</span>
        : <span className="chip chip-danger mb-0"><i className="bi bi-x-lg" />Missing</span>}</td>
    </tr>
  );
}

export default function JobDetail() {
  const { id } = useParams();
  const { data, error, loading } = useApi(`/jobs/${id}`);
  usePageTitle(data ? data.job.title : "Job Details", "Job Details");
  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { job, match, weights } = data;

  return (
    <>
      <PageHeader
        title={<>{job.title} {job.is_sample && <span className="badge sample-badge fs-6 align-middle">Sample listing</span>}</>}
        subtitle={[job.company, job.location, job.job_type, job.experience_level, job.salary_range].filter(Boolean).join(" · ")}>
        <Link to="/jobs" className="btn btn-light"><i className="bi bi-arrow-left me-1" />Back to jobs</Link>
      </PageHeader>
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="card mb-4"><div className="card-header">Description</div>
            <div className="card-body"><p style={{ whiteSpace: "pre-wrap" }} className="mb-0">{job.description}</p></div></div>
          <div className="card"><div className="card-header">Skill requirements</div>
            <div className="table-responsive" tabIndex={0} role="region" aria-label="Skill requirements (table)"><table className="table">
              <thead><tr><th>Skill</th><th>Importance</th><th>Points</th><th>Status</th></tr></thead>
              <tbody>
                {match.matched.map((s) => <SkillRow key={s.name} skill={s} weights={weights} have />)}
                {match.missing.map((s) => <SkillRow key={s.name} skill={s} weights={weights} have={false} />)}
              </tbody></table></div></div>
        </div>
        <div className="col-lg-4">
          <div className="card mb-4"><div className="card-body text-center p-4">
            <div className="small-caps mb-3">Your match</div>
            <ScoreRing score={match.percent} label="match %" />
            <p className="small text-muted mt-3">You have {match.matched.length} of {job.skills.length} listed skills.</p>
            <div className="d-grid gap-2">
              {job.apply_url && (
                <a href={job.apply_url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                  {job.is_sample ? "Find similar real jobs" : "Apply on company site"} <i className="bi bi-box-arrow-up-right ms-1" /></a>
              )}
              <Link to={withQuery("/jobs/skill-gap", { job_id: job.id })} className="btn btn-soft">Analyse skill gap</Link>
              <Link to={withQuery("/interview", { role: job.title })} className="btn btn-light">Practise interview for this role</Link>
            </div>
            {job.is_sample && <p className="small text-muted mt-3 mb-0">This is a fictional demonstration listing. The button opens a genuine job-board search for “{job.title}”.</p>}
          </div></div>
        </div>
      </div>
    </>
  );
}
