import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { ErrorState, PageHeader, PageLoader } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import "../../styles/resume-preview.css";

function Thumb({ t }) {
  const plain = ["minimal", "ats"].includes(t.slug);
  return (
    <div className="tpl-thumb mb-3" aria-hidden="true" style={t.slug === "creative" ? { paddingTop: 0 } : undefined}>
      {t.slug === "creative"
        ? <div style={{ background: t.accent_color, margin: "0 -14px 10px", padding: 14 }}><div className="h" style={{ background: "#fff" }} /></div>
        : <div className="h" style={{
            background: ["modern", "professional"].includes(t.slug) ? t.accent_color : "#374151",
            ...(t.slug === "professional" ? { marginLeft: "auto", marginRight: "auto" } : {}),
          }} />}
      <div className="l" style={{ width: "70%" }} />
      {[0, 1].map((i) => (
        <div key={i}>
          <div className="s" style={{ background: plain ? "#9ca3af" : t.accent_color }} />
          <div className="l" /><div className="l" style={{ width: "85%" }} /><div className="l" style={{ width: "60%" }} />
        </div>
      ))}
    </div>
  );
}

export default function BuilderNew() {
  usePageTitle("Choose a Template", "Resume Builder");
  const navigate = useNavigate();
  const { notify } = useUi();
  const { data, error, loading } = useApi("/builder/templates");
  const [chosen, setChosen] = useState("");
  const [title, setTitle] = useState("");
  const [prefill, setPrefill] = useState(true);
  const [busy, setBusy] = useState(false);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const template = chosen || (data.templates[0] && data.templates[0].slug) || "";

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post("/builder", { template, title, prefill });
      notify(res.message, "success");
      navigate(`/builder/${res.id}/edit`);
    } catch (err) { notify(err.message, "danger"); setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Choose a template" subtitle="You can switch templates at any time while editing.">
        <Link to="/builder" className="btn btn-light"><i className="bi bi-arrow-left me-1" />My resumes</Link>
      </PageHeader>
      <form onSubmit={onSubmit}>
        <div className="row g-4 mb-4">
          {data.templates.map((t) => (
            <div className="col-sm-6 col-lg-4 col-xxl tpl-card" key={t.slug}>
              <input type="radio" className="btn-check" name="template" id={`tpl-${t.slug}`} value={t.slug}
                     checked={template === t.slug} onChange={() => setChosen(t.slug)} />
              <label htmlFor={`tpl-${t.slug}`}>
                <div className="card h-100 hover-lift"><div className="card-body">
                  <Thumb t={t} />
                  <h2 className="h6 mb-1">{t.name} {t.is_ats_friendly && <span className="badge bg-success ms-1">ATS</span>}</h2>
                  <p className="small text-muted mb-0">{t.description}</p>
                </div></div>
              </label>
            </div>
          ))}
        </div>
        <div className="card"><div className="card-body row g-3 align-items-end">
          <div className="col-md-6">
            <label className="form-label" htmlFor="title">Resume name</label>
            <input className="form-control" id="title" maxLength={120} placeholder="e.g. Python Developer resume"
                   value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="col-md-4">
            <div className="form-check mb-2">
              <input className="form-check-input" type="checkbox" id="prefill" checked={prefill} onChange={(e) => setPrefill(e.target.checked)} />
              <label className="form-check-label" htmlFor="prefill">Start with my profile details and skills</label>
            </div>
          </div>
          <div className="col-md-2 d-grid"><button className="btn btn-primary" disabled={busy || !template}>Continue <i className="bi bi-arrow-right ms-1" /></button></div>
        </div></div>
      </form>
    </>
  );
}
