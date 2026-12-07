import { useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import Field from "../../components/Field";
import { usePageTitle } from "../../components/layout/PageContext";
import { EmptyState, ErrorState, PageHeader, PageLoader } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { useForm } from "../../hooks/useForm";
import { formatDate } from "../../lib/format";

export default function Roadmaps() {
  usePageTitle("Learning Roadmaps", "Personalised Learning Roadmap");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { notify, withLoading } = useUi();
  const { data, error, loading, reload } = useApi("/roadmaps");
  // Other pages link here with ?role=...&skills=... to pre-fill the form
  const form = useForm({ target_role: "", missing_skills: "", hours_per_week: "10" });
  const { setValues } = form;
  const role = params.get("role") || "";
  const skills = params.get("skills") || "";
  useEffect(() => {
    setValues((v) => ({ ...v, target_role: role.slice(0, 120), missing_skills: skills.slice(0, 600) }));
  }, [role, skills, setValues]);

  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await withLoading("Designing your personalised learning roadmap…", () => form.submit((v) => api.post("/roadmaps", v)));
      if (!res) return;
      notify(res.message, "success");
      navigate(`/career/roadmaps/${res.id}`);
    } catch (err) { notify(err.message, "danger"); }
  };

  const remove = async (r) => {
    if (!window.confirm("Delete this roadmap?")) return;
    try {
      notify((await api.del(`/roadmaps/${r.id}`)).message, "info");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="Plan your learning" subtitle="Generate a beginner → intermediate → advanced plan for your target role and track your progress." />
      <div className="row g-4">
        <div className="col-lg-5">
          <div className="card">
            <div className="card-header"><i className="bi bi-signpost-split me-2 text-primary" />New roadmap</div>
            <div className="card-body">
              <form onSubmit={onSubmit} noValidate>
                <Field label="Target role" placeholder="e.g. Data Analyst" {...form.field("target_role")} />
                <Field label="Skills to learn (comma separated)" placeholder="e.g. SQL, Pandas, Power BI"
                       help="Tip: use the Skill Gap Analyzer to fill this automatically. Leave empty to let the AI decide." {...form.field("missing_skills")} />
                <Field as="select" label="Study time per week" options={[["5", "~5 hours"], ["10", "~10 hours"], ["15", "~15 hours"], ["20", "20+ hours"]]}
                       {...form.field("hours_per_week")} />
                <button type="submit" className="btn btn-primary w-100" disabled={form.submitting}><i className="bi bi-stars me-1" />Generate roadmap</button>
              </form>
              {data && <p className="small text-muted mt-3 mb-0">Your current skills ({data.skill_count}) are sent so the plan builds on what you know.</p>}
            </div>
          </div>
        </div>
        <div className="col-lg-7">
          <div className="card">
            <div className="card-header"><i className="bi bi-collection me-2 text-purple" />My roadmaps</div>
            <div className="card-body">
              {loading ? <PageLoader /> : error ? <ErrorState error={error} /> : data.roadmaps.length ? data.roadmaps.map((r, i) => (
                <div key={r.id} className={`d-flex flex-wrap align-items-center gap-3 py-3 ${i ? "border-top" : ""}`}>
                  <span className="icon-badge success"><i className="bi bi-signpost-2" /></span>
                  <div className="flex-grow-1" style={{ minWidth: 180 }}>
                    <Link to={`/career/roadmaps/${r.id}`} className="fw-semibold text-decoration-none">{r.target_role}</Link>
                    <div className="small text-muted">{r.item_count} steps · ~{r.total_weeks} weeks · {formatDate(r.created_at)}</div>
                    <div className="progress mt-2" style={{ height: 6 }}><div className="progress-bar bg-success" style={{ width: `${r.progress}%` }} /></div>
                  </div>
                  <span className="fw-bold">{r.progress}%</span>
                  <button type="button" className="btn btn-sm btn-light text-danger" aria-label="Delete" onClick={() => remove(r)}><i className="bi bi-trash" /></button>
                </div>
              )) : <EmptyState icon="signpost-split">No roadmaps yet.</EmptyState>}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
