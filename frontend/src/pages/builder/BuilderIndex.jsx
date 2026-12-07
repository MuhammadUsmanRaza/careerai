import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { DateTime, ErrorState, PageHeader, PageLoader, ScoreBadge } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";

export default function BuilderIndex() {
  usePageTitle("My Resumes", "Resume Builder");
  const navigate = useNavigate();
  const { appInfo } = useAuth();
  const { notify, withLoading } = useUi();
  const { data, error, loading, reload } = useApi("/builder");

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;

  const generatePdf = async (r) => {
    try {
      const res = await withLoading("Generating your PDF…", () => api.post(`/builder/${r.id}/pdf`));
      if (res.warning) notify(res.warning, "warning");
      window.location.assign(res.download_url);
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };
  const analyse = async (r) => {
    try {
      const res = await withLoading(`Generating the PDF and analysing it with ${appInfo.ai_provider}…`, () => api.post(`/builder/${r.id}/analyze`));
      notify(res.message || res.warning, res.warning ? "warning" : "success");
      navigate(`/resume/${res.resume_id}`);
    } catch (err) { notify(err.message, "danger"); }
  };
  const duplicate = async (r) => {
    try {
      notify((await api.post(`/builder/${r.id}/duplicate`)).message, "success");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };
  const remove = async (r) => {
    if (!window.confirm(`Delete “${r.title}” and its PDF?`)) return;
    try {
      notify((await api.del(`/builder/${r.id}`)).message, "info");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="My resumes" subtitle="Build professional resumes from scratch, polish them with AI and download them as PDF.">
        <Link to="/builder/new" className="btn btn-primary"><i className="bi bi-plus-lg me-1" />Create new resume</Link>
      </PageHeader>

      {data.resumes.length ? (
        <div className="row g-4">
          {data.resumes.map((r) => {
            const pdfReady = r.has_pdf && !r.pdf_is_stale;
            return (
              <div className="col-md-6 col-xxl-4" key={r.id}>
                <div className="card h-100 hover-lift">
                  <div className="card-body d-flex flex-column">
                    <div className="d-flex gap-3 mb-3">
                      <span className="icon-badge purple"><i className="bi bi-file-earmark-richtext" /></span>
                      <div className="flex-grow-1 min-w-0">
                        <Link to={`/builder/${r.id}/edit`} className="h6 d-block mb-0 text-decoration-none text-dark text-truncate">{r.title}</Link>
                        <div className="small text-muted text-truncate">{r.full_name}{r.target_role && ` · ${r.target_role}`}</div>
                      </div>
                      {r.latest_score != null && <ScoreBadge score={r.latest_score} suffix="/100" className="align-self-start" />}
                    </div>
                    <div className="d-flex flex-wrap gap-1 mb-3 small">
                      {r.template && <span className="badge bg-light text-dark"><i className="bi bi-palette me-1" />{r.template.name}</span>}
                      <span className="badge bg-light text-dark">{r.entry_count} entries</span>
                      {pdfReady ? <span className="badge bg-success-subtle text-success">PDF up to date</span>
                        : r.has_pdf ? <span className="badge bg-warning-subtle text-warning-emphasis">PDF outdated</span>
                          : <span className="badge bg-light text-muted">No PDF yet</span>}
                    </div>
                    <div className="small text-muted mb-3">Updated <DateTime value={r.updated_at} /></div>
                    <div className="mt-auto d-flex flex-wrap gap-2">
                      <Link to={`/builder/${r.id}/edit`} className="btn btn-soft btn-sm"><i className="bi bi-pencil me-1" />Edit</Link>
                      {pdfReady
                        ? <a href={`/api/builder/${r.id}/download`} className="btn btn-primary btn-sm"><i className="bi bi-download me-1" />PDF</a>
                        : <button type="button" className="btn btn-primary btn-sm" onClick={() => generatePdf(r)}><i className="bi bi-file-earmark-pdf me-1" />Generate PDF</button>}
                      <button type="button" className="btn btn-light btn-sm" onClick={() => analyse(r)}><i className="bi bi-clipboard-data me-1" />Analyse</button>
                      <button type="button" className="btn btn-light btn-sm" title="Duplicate" onClick={() => duplicate(r)}>
                        <i className="bi bi-copy" /><span className="visually-hidden">Duplicate</span></button>
                      <button type="button" className="btn btn-light btn-sm text-danger" title="Delete" onClick={() => remove(r)}>
                        <i className="bi bi-trash" /><span className="visually-hidden">Delete</span></button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card"><div className="empty-state py-5">
          <i className="bi bi-file-earmark-richtext" />
          <h2 className="h5 text-dark">You have not built a resume yet</h2>
          <p>Pick a template, fill in a few steps and download a professional PDF.</p>
          <Link to="/builder/new" className="btn btn-primary">Create my first resume</Link>
        </div></div>
      )}
    </>
  );
}
