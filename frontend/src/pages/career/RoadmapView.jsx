import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { ErrorState, PageHeader, PageLoader, ResourceLinks } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { formatDate } from "../../lib/format";

const STAGES = [["beginner", "#34d399"], ["intermediate", "#60a5fa"], ["advanced", "#a78bfa"]];

export default function RoadmapView() {
  const { id } = useParams();
  const { notify } = useUi();
  const { data, error, loading, setData } = useApi(`/roadmaps/${id}`);
  const [busyItem, setBusyItem] = useState(null);
  usePageTitle(data ? `Roadmap · ${data.roadmap.target_role}` : "Learning Roadmap", "Learning Roadmap");

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { roadmap } = data;

  const toggle = async (item) => {
    setBusyItem(item.id);
    try {
      const res = await api.post(`/roadmaps/items/${item.id}/toggle`);
      setData((d) => ({
        ...d,
        roadmap: {
          ...d.roadmap, progress: res.progress,
          items: d.roadmap.items.map((it) => (it.id === item.id ? { ...it, is_completed: res.completed } : it)),
        },
      }));
    } catch (err) { notify(err.message, "danger"); } finally { setBusyItem(null); }
  };

  return (
    <>
      <PageHeader title={roadmap.target_role}
        subtitle={`${roadmap.items.length} steps · estimated ${roadmap.total_weeks} weeks · created ${formatDate(roadmap.created_at)}`}>
        <Link to="/career/roadmaps" className="btn btn-light"><i className="bi bi-arrow-left me-1" />All roadmaps</Link>
      </PageHeader>

      <div className="card mb-4">
        <div className="card-body d-flex flex-wrap align-items-center gap-4">
          <div className="flex-grow-1" style={{ minWidth: 240 }}>
            <p className="mb-2">{roadmap.summary}</p>
            <div className="d-flex justify-content-between small mb-1"><span className="fw-semibold">Your progress</span><span>{roadmap.progress}%</span></div>
            <div className="progress" style={{ height: 10 }}><div className="progress-bar bg-success" style={{ width: `${roadmap.progress}%` }} /></div>
          </div>
        </div>
      </div>

      <div className="row g-4">
        {STAGES.map(([stage, color]) => {
          const items = roadmap.items.filter((i) => i.stage === stage);
          const weeks = items.reduce((s, i) => s + i.estimated_weeks, 0);
          return (
            <div className="col-lg-4 stage-col" key={stage}>
              <div className="card h-100">
                <div className="card-body">
                  <div className="stage-head">
                    <span className="stage-dot" style={{ background: color }} />
                    <h2 className="h5 mb-0 text-capitalize">{stage}</h2>
                    <span className="badge bg-light text-dark ms-auto">~{weeks} wks</span>
                  </div>
                  {items.length ? items.map((item) => (
                    <div key={item.id} className={`roadmap-item ${item.is_completed ? "done" : ""}`}>
                      <div className="form-check">
                        <input className="form-check-input" type="checkbox" id={`chk${item.id}`} checked={item.is_completed}
                               disabled={busyItem === item.id} onChange={() => toggle(item)} />
                        <label className="form-check-label fw-semibold ri-title" htmlFor={`chk${item.id}`}>{item.title}</label>
                      </div>
                      <div className="small text-muted mb-2">
                        {item.skill_name && <span className="badge bg-light text-dark me-1">{item.skill_name}</span>}
                        <i className="bi bi-clock me-1" />{item.estimated_weeks} week{item.estimated_weeks !== 1 ? "s" : ""}
                      </div>
                      {item.description && <p className="small mb-2">{item.description}</p>}
                      <ResourceLinks resources={item.resources} />
                    </div>
                  )) : <p className="small text-muted">No steps in this stage.</p>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="small text-muted mt-3"><i className="bi bi-patch-check-fill text-success" /> Green links are verified resources from the CareerAI catalogue.{" "}
        <i className="bi bi-search" /> Grey links are AI-suggested resource names that open a web search — CareerAI does not invent URLs.</p>
    </>
  );
}
