import { useEffect } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import Field from "../../components/Field";
import { usePageTitle } from "../../components/layout/PageContext";
import { DateTime, ErrorState, PageHeader, PageLoader, ResourceLinks, useSpotlight } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { useForm } from "../../hooks/useForm";
import { scoreClass, withQuery } from "../../lib/format";

function RecommendationCard({ item }) {
  const { rec, gap, resources } = item;
  const ref = useSpotlight();
  const have = new Set(gap.have);
  return (
    <div className="card mb-4 hover-lift" ref={ref} data-spotlight="">
      <div className="card-body p-4">
        <div className="d-flex flex-wrap align-items-start gap-3 mb-3">
          <span className="icon-badge purple"><i className="bi bi-compass" /></span>
          <div className="flex-grow-1">
            <h2 className="h5 mb-1">{rec.career_title}</h2>
            <div className="small text-muted">{rec.outlook}</div>
          </div>
          <div className="text-center"><div className={`fs-4 fw-bold text-${scoreClass(rec.match_score)}`}>{rec.match_score}%</div><div className="small text-muted">AI match</div></div>
        </div>
        <h3 className="small-caps">Why it suits you</h3>
        <p>{rec.reason}</p>
        <div className="row g-3">
          <div className="col-md-6">
            <h3 className="small-caps">Required skills · you have {gap.have.length}/{(rec.required_skills || []).length}</h3>
            {(rec.required_skills || []).map((s) => (
              <span key={s} className={`chip ${have.has(s) ? "chip-success" : "chip-danger"}`}>
                <i className={`bi ${have.has(s) ? "bi-check-lg" : "bi-x-lg"}`} />{s}</span>
            ))}
          </div>
          <div className="col-md-6">
            <h3 className="small-caps">Learning resources</h3>
            <ResourceLinks resources={resources} />
            <div className="small text-muted"><i className="bi bi-patch-check-fill text-success" /> verified catalogue link ·{" "}
              <i className="bi bi-search" /> AI suggestion (web search)</div>
          </div>
        </div>
        <div className="d-flex flex-wrap gap-2 mt-3">
          <Link className="btn btn-soft btn-sm" to={withQuery("/career/roadmaps", { role: rec.career_title, skills: gap.missing.join(", ") })}>
            <i className="bi bi-signpost-split me-1" />Learning roadmap</Link>
          <Link className="btn btn-light btn-sm" to={withQuery("/interview", { role: rec.career_title })}>
            <i className="bi bi-chat-square-dots me-1" />Practise interview</Link>
        </div>
      </div>
    </div>
  );
}

export default function CareerGuidance() {
  usePageTitle("Career Guidance", "AI Career Guidance");
  const { refresh } = useAuth();
  const { notify, withLoading } = useUi();
  const { data, error, loading, reload } = useApi("/career");
  const form = useForm({ education_level: "", field_of_study: "", institution: "", interests: "", career_goal: "" });
  const { setValues } = form;
  useEffect(() => { if (data) setValues(data.profile); }, [data, setValues]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;

  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await withLoading("Analysing your profile and matching careers…", () => form.submit((v) => api.post("/career", v)));
      if (!res) return;
      notify(res.message, "success");
      refresh();
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="Discover careers that fit you" subtitle="AI analyses your education, skills, interests, resume and interview results." />
      <div className="row g-4">
        <div className="col-xl-4">
          <div className="card">
            <div className="card-header"><i className="bi bi-mortarboard me-2 text-primary" />Your background</div>
            <div className="card-body">
              <form onSubmit={onSubmit} noValidate>
                <Field as="select" label="Education level" options={data.education_levels} {...form.field("education_level")} />
                <Field label="Field of study" placeholder="e.g. Computer Science" {...form.field("field_of_study")} />
                <Field label="Institution" {...form.field("institution")} />
                <Field as="textarea" rows={3} label="Interests" placeholder="e.g. building websites, analysing data, design, AI" {...form.field("interests")} />
                <Field label="Career goal (optional)" placeholder="e.g. Work remotely as a developer" {...form.field("career_goal")} />
                <div className="mb-3">
                  <label className="form-label">Your skills ({data.skills.length})</label>
                  <div>{data.skills.length ? data.skills.map((s) => <span key={s.id} className="chip">{s.name}</span>)
                    : <span className="small text-danger">No skills yet.</span>}</div>
                  <Link to="/profile#skills" className="small">Manage skills →</Link>
                </div>
                <button type="submit" className="btn btn-primary w-100" disabled={form.submitting}><i className="bi bi-stars me-1" />Get AI career recommendations</button>
                <p className="small text-muted mt-2 mb-0">Saving also updates your profile.</p>
              </form>
            </div>
          </div>
        </div>
        <div className="col-xl-8">
          {data.items.length ? (
            <>
              <p className="small text-muted"><i className="bi bi-clock me-1" />Generated <DateTime value={data.generated_at} />. Skill comparison uses your current profile skills.</p>
              {data.items.map((it) => <RecommendationCard key={it.rec.id} item={it} />)}
            </>
          ) : (
            <div className="card"><div className="card-body empty-state py-5">
              <i className="bi bi-compass" />
              <h2 className="h5 text-dark">No recommendations yet</h2>
              <p>Fill in your background, make sure you have added some skills, then click <strong>Get AI career recommendations</strong>.</p>
            </div></div>
          )}
        </div>
      </div>
    </>
  );
}
