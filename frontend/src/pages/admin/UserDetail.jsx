import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { DateTime, ErrorState, PageLoader, ScoreBadge } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { formatDate } from "../../lib/format";

export default function UserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useUi();
  const { data, error, loading, setData } = useApi(`/admin/users/${id}`);
  usePageTitle(data ? data.user.full_name : "Student Details", "Student Details");
  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { user, analyses, interviews } = data;

  const toggle = async () => {
    try {
      const res = await api.post(`/admin/users/${user.id}/toggle`);
      notify(res.message, "success");
      setData((d) => ({ ...d, user: { ...d.user, is_active_account: res.is_active_account } }));
    } catch (err) { notify(err.message, "danger"); }
  };
  const remove = async () => {
    if (!window.confirm("Permanently delete this student and ALL their data (resumes, interviews, roadmaps)?")) return;
    try {
      notify((await api.del(`/admin/users/${user.id}`)).message, "info");
      navigate("/admin/users");
    } catch (err) { notify(err.message, "danger"); }
  };
  const or = (v) => v || "—";

  return (
    <>
      <div className="page-header">
        <div className="d-flex align-items-center gap-3">
          <div className="avatar lg">{user.initials}</div>
          <div><h1>{user.full_name}</h1><p>{user.email} · {user.is_admin ? "Administrator" : "Student"} · joined {formatDate(user.created_at)}</p></div>
        </div>
        <div className="d-flex gap-2">
          <Link to="/admin/users" className="btn btn-light"><i className="bi bi-arrow-left me-1" />Back</Link>
          {!user.is_admin && (
            <>
              <button type="button" className="btn btn-soft" onClick={toggle}>{user.is_active_account ? "Deactivate" : "Activate"}</button>
              <button type="button" className="btn btn-light text-danger" onClick={remove}><i className="bi bi-trash me-1" />Delete</button>
            </>
          )}
        </div>
      </div>
      <div className="row g-4">
        <div className="col-lg-4">
          <div className="card"><div className="card-header">Profile</div>
            <div className="card-body small">
              <dl className="row mb-0">
                <dt className="col-5">Status</dt><dd className="col-7">{user.is_active_account ? "Active" : "Deactivated"}</dd>
                <dt className="col-5">Education</dt><dd className="col-7">{or(user.education_level)}</dd>
                <dt className="col-5">Field</dt><dd className="col-7">{or(user.field_of_study)}</dd>
                <dt className="col-5">Institution</dt><dd className="col-7">{or(user.institution)}</dd>
                <dt className="col-5">Location</dt><dd className="col-7">{or(user.location)}</dd>
                <dt className="col-5">Last login</dt><dd className="col-7"><DateTime value={user.last_login_at} /></dd>
                <dt className="col-5">Completion</dt><dd className="col-7">{user.completion}%</dd>
              </dl>
              <hr />
              <div className="fw-semibold mb-2">Skills ({user.skills.length})</div>
              {user.skills.length ? user.skills.map((s) => <span key={s.id} className="chip">{s.name}</span>) : <span className="text-muted">None</span>}
              <p className="text-muted mt-3 mb-0"><i className="bi bi-lock me-1" />Resume files and answer texts are private and are not shown to administrators.</p>
            </div></div>
        </div>
        <div className="col-lg-8">
          <div className="card mb-4"><div className="card-header">Resume analyses</div>
            <div className="table-responsive"><table className="table">
              <thead><tr><th>Date</th><th>Score</th><th>Model</th></tr></thead>
              <tbody>{analyses.length ? analyses.map((a) => (
                <tr key={a.id}><td className="small"><DateTime value={a.created_at} /></td><td><ScoreBadge score={a.overall_score} /></td><td className="small text-muted">{a.model_name}</td></tr>
              )) : <tr><td colSpan={3} className="text-muted small">No analyses.</td></tr>}</tbody></table></div></div>
          <div className="card"><div className="card-header">Interviews</div>
            <div className="table-responsive"><table className="table">
              <thead><tr><th>Role</th><th>Difficulty</th><th>Status</th><th>Score</th><th>Date</th></tr></thead>
              <tbody>{interviews.length ? interviews.map((i) => (
                <tr key={i.id}><td>{i.job_role}</td><td>{i.difficulty}</td><td className="small">{i.status.replace(/_/g, " ")}</td>
                  <td><ScoreBadge score={i.overall_score} /></td><td className="small">{formatDate(i.started_at)}</td></tr>
              )) : <tr><td colSpan={5} className="text-muted small">No interviews.</td></tr>}</tbody></table></div></div>
        </div>
      </div>
    </>
  );
}
