import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { DateTime, EmptyState, ErrorState, PageHeader, PageLoader, ScoreBadge } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { fileSize } from "../../lib/format";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export default function ResumeUpload() {
  usePageTitle("Resume Analyzer", "AI Resume Analyzer");
  const { appInfo } = useAuth();
  const { notify, withLoading } = useUi();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApi("/resumes");
  const [file, setFile] = useState(null);
  const [targetRole, setTargetRole] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!file) { notify("Please choose a resume file to upload.", "warning"); return; }
    const body = new FormData();
    body.append("resume", file);
    body.append("target_role", targetRole);
    setBusy(true);
    try {
      const res = await withLoading(`Extracting text and analysing your resume with ${appInfo.ai_provider}…`, () => api.upload("/resumes", body));
      if (res.warning) notify(res.warning, "danger"); else notify(res.message, "success");
      navigate(`/resume/${res.resume_id}`);
    } catch (err) {
      notify(err.message, "danger");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r) => {
    if (!window.confirm("Delete this resume and its analyses?")) return;
    try {
      const res = await api.del(`/resumes/${r.id}`);
      notify(res.message, "info");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  const fileLabel = file
    ? `${file.name} (${Math.round(file.size / 1024)} KB)${file.size > MAX_BYTES ? " — too large (max 5 MB)" : ""}`
    : "PDF or DOCX · max 5 MB · text-based (not scanned)";

  return (
    <>
      <PageHeader title="Analyse your resume" subtitle="Upload a PDF or DOCX resume and get a detailed AI assessment in seconds." />
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="card">
            <div className="card-body p-4">
              <form onSubmit={onSubmit}>
                <label className={`dropzone d-block mb-3 ${dragging ? "dragover" : ""}`} htmlFor="resumeFile"
                       onDragEnter={() => setDragging(true)} onDragOver={() => setDragging(true)}
                       onDragLeave={() => setDragging(false)} onDrop={() => setDragging(false)}>
                  <i className="bi bi-cloud-arrow-up" />
                  <h2 className="h5 mt-2 mb-1">Drop your resume here or click to browse</h2>
                  <p className="text-muted small mb-0">{fileLabel}</p>
                  <input id="resumeFile" type="file" accept={ACCEPT} required onChange={(e) => setFile(e.target.files[0] || null)} />
                </label>
                <div className="mb-3">
                  <label className="form-label" htmlFor="targetRole">Target job role (optional)</label>
                  <input id="targetRole" className="form-control" placeholder="e.g. Junior Python Developer" maxLength={120}
                         value={targetRole} onChange={(e) => setTargetRole(e.target.value)} />
                  <div className="form-text">Optional — the AI tailors missing skills and suggestions to this role.</div>
                </div>
                <button type="submit" className="btn btn-primary w-100 py-2" disabled={busy}><i className="bi bi-stars me-1" />Upload &amp; analyse</button>
              </form>
            </div>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="card h-100">
            <div className="card-header"><i className="bi bi-info-circle me-2 text-primary" />What you will get</div>
            <div className="card-body">
              <ul className="list-check good">
                <li>An overall score out of 100 and six section scores</li>
                <li>Strengths and weaknesses of your resume</li>
                <li>Skills missing for your target roles</li>
                <li>Concrete, actionable improvements</li>
                <li>Job roles that suit your current profile</li>
              </ul>
              <hr />
              <p className="small text-muted mb-0"><i className="bi bi-lock me-1" />Your resume is stored privately and is only visible to you.
                The extracted text is sent to {appInfo.ai_provider} for analysis.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="card mt-4">
        <div className="card-header"><i className="bi bi-clock-history me-2 text-primary" />Your resumes</div>
        {loading ? <PageLoader /> : error ? <ErrorState error={error} /> : data.resumes.length ? (
          <div className="table-responsive" tabIndex={0} role="region" aria-label="Your resumes (table)">
            <table className="table table-hover">
              <thead><tr><th>File</th><th className="d-none d-md-table-cell">Uploaded</th><th>Score</th><th className="text-end">Actions</th></tr></thead>
              <tbody>
                {data.resumes.map((r) => (
                  <tr key={r.id}>
                    <td><i className={`bi bi-file-earmark-${r.file_type === "pdf" ? "pdf text-danger" : "word text-primary"} me-1`} />
                      <Link to={`/resume/${r.id}`} className="fw-semibold text-decoration-none">{r.original_filename}</Link>
                      <div className="small text-muted">{fileSize(r.file_size)}{r.target_role && ` · ${r.target_role}`}</div></td>
                    <td className="d-none d-md-table-cell small text-muted"><DateTime value={r.uploaded_at} /></td>
                    <td>{r.latest_score !== null ? <ScoreBadge score={r.latest_score} suffix="/100" /> : <span className="badge bg-secondary">Not analysed</span>}</td>
                    <td className="text-end text-nowrap">
                      <Link to={`/resume/${r.id}`} className="btn btn-sm btn-soft me-1">View</Link>
                      <button type="button" className="btn btn-sm btn-light text-danger" aria-label="Delete" onClick={() => remove(r)}><i className="bi bi-trash" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon="inbox">No resumes uploaded yet.</EmptyState>}
      </div>
    </>
  );
}
