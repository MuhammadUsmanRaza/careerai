import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { EmptyState, ErrorState, PageHeader, PageLoader } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { plural } from "../../lib/format";

export default function AdminJobs() {
  usePageTitle("Job Listings", "Manage Job Listings");
  const { notify } = useUi();
  const { data, error, loading, setData, reload } = useApi("/admin/jobs");
  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;

  const toggle = async (j) => {
    try {
      const res = await api.post(`/admin/jobs/${j.id}/toggle`);
      notify(res.message, "success");
      setData((d) => ({ ...d, jobs: d.jobs.map((x) => (x.id === j.id ? { ...x, is_active: res.is_active } : x)) }));
    } catch (err) { notify(err.message, "danger"); }
  };
  const remove = async (j) => {
    if (!window.confirm(`Delete “${j.title}” permanently?`)) return;
    try {
      notify((await api.del(`/admin/jobs/${j.id}`)).message, "info");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="Job listings" subtitle={`${plural(data.jobs.length, "listing")}. Hidden listings are not shown to students.`}>
        <Link to="/admin/jobs/new" className="btn btn-primary"><i className="bi bi-plus-lg me-1" />New job</Link>
      </PageHeader>
      <div className="card">
        <div className="table-responsive">
          <table className="table table-hover">
            <thead><tr><th>Job</th><th className="d-none d-md-table-cell">Location / type</th><th className="d-none d-lg-table-cell">Skills</th><th>Status</th><th className="text-end">Actions</th></tr></thead>
            <tbody>
              {data.jobs.length ? data.jobs.map((j) => (
                <tr key={j.id}>
                  <td><div className="fw-semibold">{j.title}</div><div className="small text-muted">{j.company}{j.is_sample && <> · <span className="badge sample-badge">Sample</span></>}</div></td>
                  <td className="d-none d-md-table-cell small">{j.location}<div className="text-muted">{j.job_type}</div></td>
                  <td className="d-none d-lg-table-cell small">{(j.skills || []).length}</td>
                  <td>{j.is_active ? <span className="badge bg-success">Visible</span> : <span className="badge bg-secondary">Hidden</span>}</td>
                  <td className="text-end text-nowrap">
                    <Link to={`/admin/jobs/${j.id}/edit`} className="btn btn-sm btn-soft">Edit</Link>{" "}
                    <button type="button" className="btn btn-sm btn-light" onClick={() => toggle(j)}>{j.is_active ? "Hide" : "Show"}</button>{" "}
                    <button type="button" className="btn btn-sm btn-light text-danger" aria-label="Delete" onClick={() => remove(j)}><i className="bi bi-trash" /></button>
                  </td>
                </tr>
              )) : <tr><td colSpan={5}><EmptyState icon="briefcase">No job listings yet.</EmptyState></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
