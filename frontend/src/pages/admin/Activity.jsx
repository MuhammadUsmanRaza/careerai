import { Link, useSearchParams } from "react-router-dom";
import { usePageTitle } from "../../components/layout/PageContext";
import Pagination from "../../components/Pagination";
import { DateTime, EmptyState, ErrorState, PageHeader, PageLoader, ScoreBadge } from "../../components/ui";
import { useApi } from "../../hooks/useApi";

export default function Activity() {
  usePageTitle("Activity", "Platform Activity");
  const [params] = useSearchParams();
  const tab = params.get("tab") === "interviews" ? "interviews" : "resumes";
  const { data, error, loading } = useApi("/admin/activity", { tab, page: params.get("page") || "" });

  return (
    <>
      <PageHeader title="Activity" subtitle="Resume analysis and interview activity across all students." />
      <ul className="nav nav-pills mb-3">
        <li className="nav-item"><Link className={`nav-link ${tab === "resumes" ? "active" : ""}`} to="/admin/activity?tab=resumes">Resume analyses</Link></li>
        <li className="nav-item"><Link className={`nav-link ${tab === "interviews" ? "active" : ""}`} to="/admin/activity?tab=interviews">Interviews</Link></li>
      </ul>
      {loading ? <PageLoader /> : error ? <ErrorState error={error} /> : (
        <div className="card">
          <div className="table-responsive">
            <table className="table table-hover">
              {data.tab === "resumes" ? (
                <>
                  <thead><tr><th>Student</th><th>Score</th><th className="d-none d-md-table-cell">File type</th><th>Date</th></tr></thead>
                  <tbody>{data.items.length ? data.items.map((a) => (
                    <tr key={a.id}><td><Link to={`/admin/users/${a.user_id}`} className="text-decoration-none">{a.user_name}</Link></td>
                      <td><ScoreBadge score={a.overall_score} suffix="/100" /></td>
                      <td className="d-none d-md-table-cell text-uppercase small">{a.file_type || "—"}</td>
                      <td className="small text-muted"><DateTime value={a.created_at} /></td></tr>
                  )) : <tr><td colSpan={4}><EmptyState icon="file-earmark-text">No resume analyses yet.</EmptyState></td></tr>}</tbody>
                </>
              ) : (
                <>
                  <thead><tr><th>Student</th><th>Role</th><th>Difficulty</th><th>Status</th><th>Score</th><th className="d-none d-md-table-cell">Date</th></tr></thead>
                  <tbody>{data.items.length ? data.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.user ? <Link to={`/admin/users/${i.user.id}`} className="text-decoration-none">{i.user.full_name}</Link> : "—"}</td>
                      <td>{i.job_role}</td><td>{i.difficulty}</td><td className="small">{i.status.replace(/_/g, " ")}</td>
                      <td><ScoreBadge score={i.overall_score} /></td>
                      <td className="d-none d-md-table-cell small text-muted"><DateTime value={i.started_at} /></td></tr>
                  )) : <tr><td colSpan={6}><EmptyState icon="chat-square-dots">No interviews yet.</EmptyState></td></tr>}</tbody>
                </>
              )}
            </table>
          </div>
          <Pagination pagination={data.pagination} />
        </div>
      )}
    </>
  );
}
