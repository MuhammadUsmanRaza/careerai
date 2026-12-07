import { Link } from "react-router-dom";
import Chart from "../../components/Chart";
import { TopbarActions, usePageTitle } from "../../components/layout/PageContext";
import { CountUp, DateTime, EmptyState, ErrorState, PageLoader, ScoreRing, useSpotlight } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useApi } from "../../hooks/useApi";
import { scoreClass, truncate, withQuery } from "../../lib/format";

const QUICK_ACTIONS = [
  ["/resume", "file-earmark-text", "Resume Analyzer", "Score & fix your resume", ""],
  ["/interview", "chat-square-dots", "Mock Interview", "Practise with instant feedback", "b"],
  ["/career", "compass", "Career Guidance", "Find paths that fit you", "g"],
  ["/jobs/skill-gap", "bar-chart-steps", "Skill Gap", "See what to learn next", "a"],
];

function QuickAction({ to, icon, title, sub, tone }) {
  const ref = useSpotlight();
  return (
    <Link className="qa" to={to} ref={ref} data-spotlight="">
      <span className={`qa-icon ${tone}`}><i className={`bi bi-${icon}`} /></span>
      <span className="min-w-0"><span className="qa-title">{title}</span><span className="qa-sub">{sub}</span></span>
      <i className="bi bi-arrow-up-right qa-arrow" aria-hidden="true" />
    </Link>
  );
}

export default function Dashboard() {
  usePageTitle("Dashboard");
  const { user } = useAuth();
  const { data, error, loading } = useApi("/dashboard");
  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { completion, latest_analysis: latest, charts, job_matches: jobs, careers, skill_suggestions: suggestions, roadmap } = data;

  return (
    <>
      <TopbarActions>
        <Link to="/resume" className="btn btn-light btn-sm d-none d-md-inline-flex"><i className="bi bi-file-earmark-arrow-up me-1" />Upload resume</Link>
        <Link to="/interview" className="btn btn-primary btn-sm d-none d-sm-inline-flex"><i className="bi bi-plus-lg me-1" />New interview</Link>
      </TopbarActions>

      <section className="greeting greeting-hero">
        <div className="greeting-copy">
          <span className="eyebrow">Your career dashboard</span>
          <h1>Welcome back, <em>{user.first_name}.</em></h1>
          <p className="greeting-sub">Your resume, interviews and roadmap in one place. Pick up where you left off.</p>
          <div className="greeting-actions">
            <Link to="/interview" className="btn btn-ivory btn-sm"><i className="bi bi-mic me-1" />Practice an interview</Link>
            <Link to="/resume" className="btn btn-ghost-light btn-sm"><i className="bi bi-file-earmark-arrow-up me-1" />Analyse a resume</Link>
          </div>
        </div>
        <div className="completion">
          <div className="completion-ring" style={{ "--value": completion }} role="img" aria-label={`Profile ${completion}% complete`}>
            <span><CountUp value={completion} /><small>%</small></span>
          </div>
          <div className="min-w-0">
            <div className="completion-title">Profile completion</div>
            <div className="completion-sub">{completion >= 100 ? "Your profile is complete — great work." : "A complete profile gives sharper AI results."}</div>
            {completion < 100 && <Link to="/profile" className="small d-inline-block mt-2">Complete your profile <i className="bi bi-arrow-right" /></Link>}
          </div>
        </div>
      </section>

      <nav className="quick-actions mb-4" aria-label="Quick actions">
        {QUICK_ACTIONS.map(([to, icon, title, sub, tone]) => <QuickAction key={to} to={to} icon={icon} title={title} sub={sub} tone={tone} />)}
      </nav>

      <section className="card stats-strip mb-4" aria-label="Key numbers">
        <div className="stat">
          <div className="stat-k"><i className="bi bi-file-earmark-text" />Latest resume score</div>
          <div className="stat-v">{latest ? <><CountUp value={latest.overall_score} /><small>/100</small></> : "—"}</div>
        </div>
        <div className="stat">
          <div className="stat-k"><i className="bi bi-chat-square-text" />Interviews completed</div>
          <div className="stat-v"><CountUp value={data.interviews_completed} /></div>
        </div>
        <div className="stat">
          <div className="stat-k"><i className="bi bi-graph-up" />Average interview score</div>
          <div className="stat-v">{data.avg_interview !== null ? <><CountUp value={data.avg_interview} /><small>/100</small></> : "—"}</div>
        </div>
        <div className="stat">
          <div className="stat-k"><i className="bi bi-stars" />Skills in profile</div>
          <div className="stat-v"><CountUp value={data.skill_count} /></div>
        </div>
      </section>

      <div className="row g-4 mb-4">
        <div className="col-lg-8">
          <div className="card h-100">
            <div className="card-header d-flex justify-content-between align-items-center">
              <span><i className="bi bi-graph-up me-2 text-primary" />Interview performance</span>
              <Link to="/interview" className="small">History</Link>
            </div>
            <div className="card-body">
              {charts.interviews.scores.length
                ? <Chart type="line" labels={charts.interviews.labels} values={charts.interviews.scores} label="Interview score" ariaLabel="Interview score trend" />
                : <EmptyState icon="chat-square-dots">Complete a mock interview to see your progress here.
                    <div className="mt-3"><Link to="/interview" className="btn btn-soft btn-sm">Start an interview</Link></div></EmptyState>}
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card h-100">
            <div className="card-header"><i className="bi bi-pie-chart me-2 text-purple" />Skills by category</div>
            <div className="card-body">
              {charts.skills.counts.length
                ? <Chart type="doughnut" labels={charts.skills.labels} values={charts.skills.counts} height={300} ariaLabel="Skills by category" />
                : <EmptyState icon="tags">Add skills to your profile.
                    <div className="mt-3"><Link to="/profile#skills" className="btn btn-soft btn-sm">Add skills</Link></div></EmptyState>}
            </div>
          </div>
        </div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-lg-4">
          <div className="card h-100">
            <div className="card-header"><i className="bi bi-file-earmark-text me-2 text-primary" />Latest resume analysis</div>
            <div className="card-body text-center">
              {latest ? (
                <>
                  <ScoreRing score={latest.overall_score} />
                  <p className="small text-muted mt-3 mb-3">{truncate(latest.summary, 140)}</p>
                  <Link to={`/resume/${latest.resume_id}`} className="btn btn-soft btn-sm">View full report</Link>
                  {charts.resumes.scores.length > 1 && (
                    <div className="mt-3"><Chart type="bar" labels={charts.resumes.labels} values={charts.resumes.scores} label="Resume score" isScore height={120} ariaLabel="Resume score history" /></div>
                  )}
                </>
              ) : (
                <EmptyState icon="file-earmark-arrow-up">No resume analysed yet.
                  <div className="mt-3"><Link to="/resume" className="btn btn-soft btn-sm">Upload resume</Link></div></EmptyState>
              )}
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card h-100">
            <div className="card-header d-flex justify-content-between"><span><i className="bi bi-briefcase me-2 text-primary" />Recommended jobs</span>
              <Link to="/jobs" className="small">All jobs</Link></div>
            <div className="card-body">
              {jobs.length ? jobs.map((m) => (
                <Link key={m.job.id} to={`/jobs/${m.job.id}`} className="d-flex align-items-center gap-3 mb-3 text-decoration-none text-reset">
                  <span className="icon-badge primary"><i className="bi bi-building" /></span>
                  <div className="flex-grow-1 min-w-0">
                    <div className="fw-semibold text-truncate">{m.job.title}</div>
                    <div className="small text-muted text-truncate">{m.job.company} · {m.job.location}</div>
                  </div>
                  <span className={`badge bg-${scoreClass(m.percent)}`}>{m.percent}%</span>
                </Link>
              )) : <EmptyState icon="briefcase">Add skills to your profile to get job matches.</EmptyState>}
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card h-100">
            <div className="card-header d-flex justify-content-between"><span><i className="bi bi-compass me-2 text-purple" />Recommended careers</span>
              <Link to="/career" className="small">Details</Link></div>
            <div className="card-body">
              {careers.length ? careers.map((c) => (
                <div className="mb-3" key={c.id}>
                  <div className="d-flex justify-content-between small mb-1"><span className="fw-semibold">{c.career_title}</span><span className="text-muted">{c.match_score}%</span></div>
                  <div className="progress"><div className="progress-bar" style={{ width: `${c.match_score}%` }} /></div>
                </div>
              )) : (
                <EmptyState icon="compass">Get AI career recommendations based on your profile.
                  <div className="mt-3"><Link to="/career" className="btn btn-soft btn-sm">Get recommendations</Link></div></EmptyState>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-5">
          <div className="card h-100">
            <div className="card-header"><i className="bi bi-lightbulb me-2 text-warning" />Skill improvement suggestions</div>
            <div className="card-body">
              {suggestions.length ? (
                <>
                  <p className="small text-muted">Based on your latest resume analysis and your best job matches:</p>
                  {suggestions.map((s) => <span key={s} className="chip chip-warning">{s}</span>)}
                  <div className="mt-3">
                    <Link to={withQuery("/career/roadmaps", { role: jobs.length ? jobs[0].job.title : "", skills: suggestions.join(", ") })} className="btn btn-soft btn-sm">
                      <i className="bi bi-signpost-split me-1" />Build a learning roadmap</Link>
                  </div>
                </>
              ) : <EmptyState icon="lightbulb">Analyse your resume or add skills to receive suggestions.</EmptyState>}
              {roadmap && (
                <>
                  <hr />
                  <div className="d-flex justify-content-between small mb-1"><span className="fw-semibold">Roadmap: {roadmap.target_role}</span><span>{roadmap.progress}%</span></div>
                  <div className="progress mb-2"><div className="progress-bar bg-success" style={{ width: `${roadmap.progress}%` }} /></div>
                  <Link to={`/career/roadmaps/${roadmap.id}`} className="small">Continue learning →</Link>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="col-lg-7">
          <div className="card h-100">
            <div className="card-header"><i className="bi bi-clock-history me-2 text-primary" />Recent activity</div>
            <div className="card-body py-2">
              {data.activities.length ? data.activities.map((a, i) => (
                <Link key={i} className="activity-item" to={a.url}>
                  <span className={`icon-badge ${a.color}`}><i className={`bi bi-${a.icon}`} /></span>
                  <div><div className="activity-text fw-semibold small">{a.text}</div><div className="small text-muted"><DateTime value={a.time} /></div></div>
                </Link>
              )) : <EmptyState icon="clock-history">Your activity will appear here.</EmptyState>}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
