import { Link } from "react-router-dom";
import Chart from "../../components/Chart";
import { usePageTitle } from "../../components/layout/PageContext";
import { EmptyState, ErrorState, PageHeader, PageLoader, ScoreBadge } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { formatDate } from "../../lib/format";

export default function AdminDashboard() {
  usePageTitle("Admin Overview");
  const { data, error, loading } = useApi("/admin/stats");
  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { stats, charts, recent_users: recentUsers, recent_interviews: recentInterviews } = data;

  const tiles = [
    ["people", "primary", stats.students, "Registered students", "/admin/users"],
    ["person-check", "success", stats.active_students, "Active students", "/admin/users"],
    ["file-earmark-text", "purple", stats.analyses, "Resume analyses", "/admin/activity?tab=resumes"],
    ["chat-square-dots", "info", stats.interviews, "Interviews started", "/admin/activity?tab=interviews"],
    ["trophy", "warning", stats.interviews_completed, "Interviews completed", "/admin/activity?tab=interviews"],
    ["briefcase", "primary", stats.jobs, "Active job listings", "/admin/jobs"],
    ["tags", "purple", stats.skills, "Skills in catalogue", "/admin/skills"],
    ["signpost-split", "success", stats.roadmaps, "Roadmaps generated", null],
  ];

  return (
    <>
      <PageHeader title="Platform statistics" subtitle="Live figures from the CareerAI database." />
      <div className="row g-3 mb-4">
        {tiles.map(([icon, color, value, label, url]) => (
          <div className="col-6 col-lg-3" key={label}>
            <div className={`card h-100 ${url ? "hover-lift" : ""}`}><div className="card-body stat-card">
              <span className={`icon-badge ${color}`}><i className={`bi bi-${icon}`} /></span>
              <div><div className="stat-value">{value}</div>
                <div className="stat-label">{url ? <Link to={url} className="stretched-link text-reset text-decoration-none">{label}</Link> : label}</div></div>
            </div></div>
          </div>
        ))}
      </div>

      <div className="row g-4 mb-4">
        <div className="col-lg-8"><div className="card h-100"><div className="card-header">New student registrations (last 14 days)</div>
          <div className="card-body"><Chart type="bar" labels={charts.registrations.labels} values={charts.registrations.counts} label="Registrations" ariaLabel="Registrations chart" /></div></div></div>
        <div className="col-lg-4"><div className="card h-100"><div className="card-header">Interviews by difficulty</div>
          <div className="card-body">{stats.interviews
            ? <Chart type="doughnut" labels={charts.difficulty.labels} values={charts.difficulty.counts} colors={["#34d399", "#fbbf24", "#fb7185"]} ariaLabel="Interviews by difficulty" />
            : <EmptyState icon="pie-chart">No interviews yet.</EmptyState>}</div></div></div>
      </div>

      <div className="row g-4">
        <div className="col-lg-4"><div className="card h-100"><div className="card-header">Resume score distribution</div>
          <div className="card-body">
            <div className="d-flex justify-content-around text-center mb-3">
              <div><div className="fs-4 fw-bold">{stats.avg_resume ?? "—"}</div><div className="small text-muted">Avg resume</div></div>
              <div><div className="fs-4 fw-bold">{stats.avg_interview ?? "—"}</div><div className="small text-muted">Avg interview</div></div>
            </div>
            <Chart type="bar" labels={charts.resume_scores.labels} values={charts.resume_scores.counts} label="Resumes" height={180} ariaLabel="Resume score distribution" />
          </div></div></div>
        <div className="col-lg-4"><div className="card h-100">
          <div className="card-header d-flex justify-content-between">Newest students <Link to="/admin/users" className="small">All</Link></div>
          <div className="card-body py-2">
            {recentUsers.length ? recentUsers.map((u) => (
              <Link key={u.id} to={`/admin/users/${u.id}`} className="activity-item">
                <div className="avatar">{u.initials}</div>
                <div className="min-w-0"><div className="fw-semibold small activity-text text-truncate">{u.full_name}</div><div className="small text-muted">{formatDate(u.created_at)}</div></div>
              </Link>
            )) : <EmptyState icon="people">No students yet.</EmptyState>}
          </div></div></div>
        <div className="col-lg-4"><div className="card h-100">
          <div className="card-header d-flex justify-content-between">Latest interviews <Link to="/admin/activity?tab=interviews" className="small">All</Link></div>
          <div className="card-body py-2">
            {recentInterviews.length ? recentInterviews.map((i) => (
              <div key={i.id} className="activity-item">
                <span className="icon-badge info"><i className="bi bi-chat-square-dots" /></span>
                <div className="min-w-0 flex-grow-1"><div className="fw-semibold small text-truncate">{i.job_role} · {i.difficulty}</div>
                  <div className="small text-muted text-truncate">{i.user && i.user.full_name} · {formatDate(i.started_at)}</div></div>
                {i.overall_score != null && <ScoreBadge score={i.overall_score} className="align-self-center" />}
              </div>
            )) : <EmptyState icon="chat-square-dots">No interviews yet.</EmptyState>}
          </div></div></div>
      </div>
    </>
  );
}
