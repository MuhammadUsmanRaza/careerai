import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import Pagination from "../../components/Pagination";
import { DateTime, EmptyState, ErrorState, PageHeader, PageLoader } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { formatDate, plural } from "../../lib/format";

export default function Users() {
  usePageTitle("Students", "Registered Students");
  const { notify } = useUi();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const { data, error, loading, setData } = useApi("/admin/users", { q, page: params.get("page") || "" });
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);

  const toggle = async (u) => {
    try {
      const res = await api.post(`/admin/users/${u.id}/toggle`);
      notify(res.message, "success");
      setData((d) => ({ ...d, users: d.users.map((x) => (x.id === u.id ? { ...x, is_active_account: res.is_active_account } : x)) }));
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="Students" subtitle={data ? `${plural(data.pagination.total, "student account")}.` : " "}>
        <form className="d-flex gap-2" onSubmit={(e) => { e.preventDefault(); setParams(search ? { q: search } : {}); }}>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} className="form-control" placeholder="Search name or email" aria-label="Search students" />
          <button className="btn btn-primary" aria-label="Search"><i className="bi bi-search" /></button>
        </form>
      </PageHeader>
      {loading ? <PageLoader /> : error ? <ErrorState error={error} /> : (
        <div className="card">
          <div className="table-responsive">
            <table className="table table-hover">
              <thead><tr><th>Student</th><th className="d-none d-md-table-cell">Registered</th><th className="d-none d-lg-table-cell">Last login</th><th>Status</th><th className="text-end">Actions</th></tr></thead>
              <tbody>
                {data.users.length ? data.users.map((u) => (
                  <tr key={u.id}>
                    <td><div className="d-flex align-items-center gap-2"><div className="avatar">{u.initials}</div>
                      <div className="min-w-0"><Link to={`/admin/users/${u.id}`} className="fw-semibold text-decoration-none">{u.full_name}</Link>
                        <div className="small text-muted text-truncate">{u.email}</div></div></div></td>
                    <td className="d-none d-md-table-cell small text-muted">{formatDate(u.created_at)}</td>
                    <td className="d-none d-lg-table-cell small text-muted"><DateTime value={u.last_login_at} /></td>
                    <td>{u.is_active_account ? <span className="badge bg-success">Active</span> : <span className="badge bg-secondary">Deactivated</span>}</td>
                    <td className="text-end text-nowrap">
                      <Link to={`/admin/users/${u.id}`} className="btn btn-sm btn-soft">View</Link>{" "}
                      <button type="button" className="btn btn-sm btn-light" onClick={() => toggle(u)}>{u.is_active_account ? "Deactivate" : "Activate"}</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={5}><EmptyState icon="people">No students found.</EmptyState></td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={data.pagination} />
        </div>
      )}
    </>
  );
}
