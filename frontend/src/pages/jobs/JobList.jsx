import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { usePageTitle } from "../../components/layout/PageContext";
import { EmptyState, ErrorState, PageHeader, PageLoader, useSpotlight } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { plural, scoreClass } from "../../lib/format";

function JobCard({ result }) {
  const { job, percent, matched, missing } = result;
  const ref = useSpotlight();
  return (
    <div className="col-md-6 col-xxl-4">
      <div className="card h-100 hover-lift" ref={ref} data-spotlight="">
        <div className="card-body d-flex flex-column">
          <div className="d-flex gap-3 mb-3">
            <span className="icon-badge primary"><i className="bi bi-building" /></span>
            <div className="flex-grow-1 min-w-0">
              <Link to={`/jobs/${job.id}`} className="h6 d-block mb-0 text-decoration-none text-dark">{job.title}</Link>
              <div className="small text-muted">{job.company}</div>
            </div>
            <div className="text-center"><div className={`fw-bold fs-5 text-${scoreClass(percent)}`}>{percent}%</div><div className="small text-muted" style={{ fontSize: ".7rem" }}>match</div></div>
          </div>
          <div className="d-flex flex-wrap gap-1 mb-3">
            <span className="badge bg-light text-dark"><i className="bi bi-geo-alt me-1" />{job.location}</span>
            <span className="badge bg-light text-dark"><i className="bi bi-clock me-1" />{job.job_type}</span>
            <span className="badge bg-light text-dark">{job.experience_level}</span>
            {job.is_sample && <span className="badge sample-badge">Sample</span>}
          </div>
          <div className="progress mb-3"><div className={`progress-bar bg-${scoreClass(percent)}`} style={{ width: `${percent}%` }} /></div>
          <div className="small mb-1 fw-semibold">You have</div>
          <div className="mb-2">{matched.length ? matched.map((s) => <span key={s.name} className="chip chip-success">{s.name}</span>) : <span className="small text-muted">—</span>}</div>
          <div className="small mb-1 fw-semibold">Missing</div>
          <div className="mb-3">{missing.length ? missing.map((s) => (
            <span key={s.name} className="chip chip-danger">{s.name}{s.importance === "preferred" && <span className="fw-normal opacity-75"> (pref.)</span>}</span>
          )) : <span className="small text-success">Nothing — great fit!</span>}</div>
          <div className="mt-auto d-flex gap-2">
            <Link to={`/jobs/${job.id}`} className="btn btn-soft btn-sm flex-fill">Details</Link>
            {job.apply_url && (
              <a href={job.apply_url} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm flex-fill">
                {job.is_sample ? "Find similar jobs" : "Apply"} <i className="bi bi-box-arrow-up-right ms-1" /></a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function JobList() {
  usePageTitle("Job Matches", "Smart Job Recommendations");
  const [params, setParams] = useSearchParams();
  const query = { q: params.get("q") || "", location: params.get("location") || "", type: params.get("type") || "", sort: params.get("sort") || "match" };
  const { data, error, loading } = useApi("/jobs", query);
  const [filters, setFilters] = useState(query);
  const key = params.toString();
  useEffect(() => {
    setFilters({ q: params.get("q") || "", location: params.get("location") || "", type: params.get("type") || "", sort: params.get("sort") || "match" });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = (e) => {
    e.preventDefault();
    setParams(Object.fromEntries(Object.entries(filters).filter(([k, v]) => v && !(k === "sort" && v === "match"))));
  };
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <PageHeader title="Jobs matched to your skills" subtitle={data ? `${plural(data.results.length, "listing")} found.` : " "}>
        <Link to="/jobs/skill-gap" className="btn btn-soft"><i className="bi bi-bar-chart-steps me-1" />Skill gap analyzer</Link>
      </PageHeader>

      {data && (
        <div className="alert alert-light border d-flex gap-2 small">
          <i className="bi bi-info-circle text-primary" />
          <div><strong>Demonstration data:</strong> listings marked <span className="badge sample-badge">Sample</span> are fictional examples for this project —
            CareerAI is not connected to a live job API. Their “Find similar jobs” button opens a real public job-board search for that role.
            <br /><strong>How matching works:</strong> required skills count {data.weights.required} points, preferred skills {data.weights.preferred} point.
            Match % = points for skills you have ÷ total points.</div>
        </div>
      )}
      {data && !data.has_skills && (
        <div className="alert alert-warning small"><i className="bi bi-exclamation-triangle me-1" />You have no skills in your profile, so all matches are 0%.{" "}
          <Link to="/profile#skills" className="alert-link">Add your skills</Link>.</div>
      )}

      <form className="card mb-4" onSubmit={onSubmit}>
        <div className="card-body row g-2 align-items-end">
          <div className="col-md-4"><label className="form-label small" htmlFor="q">Job title</label>
            <input type="search" className="form-control" id="q" value={filters.q} onChange={set("q")} placeholder="e.g. Developer" /></div>
          <div className="col-md-3"><label className="form-label small" htmlFor="location">Location</label>
            <input type="text" className="form-control" id="location" value={filters.location} onChange={set("location")} list="locations" placeholder="Any" />
            <datalist id="locations">{(data ? data.locations : []).map((l) => <option key={l} value={l} />)}</datalist></div>
          <div className="col-md-2"><label className="form-label small" htmlFor="type">Job type</label>
            <select className="form-select" id="type" value={filters.type} onChange={set("type")}><option value="">Any</option>
              {(data ? data.job_types : []).map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
          <div className="col-md-2"><label className="form-label small" htmlFor="sort">Sort by</label>
            <select className="form-select" id="sort" value={filters.sort} onChange={set("sort")}>
              <option value="match">Best match</option><option value="newest">Newest</option></select></div>
          <div className="col-md-1 d-grid"><button className="btn btn-primary" aria-label="Search"><i className="bi bi-search" /></button></div>
        </div>
      </form>

      {loading ? <PageLoader /> : error ? <ErrorState error={error} /> : (
        <div className="row g-4">
          {data.results.length ? data.results.map((r) => <JobCard key={r.job.id} result={r} />) : (
            <div className="col-12"><div className="card"><EmptyState icon="search">No jobs match your filters.
              <div className="mt-2"><Link to="/jobs">Clear filters</Link></div></EmptyState></div></div>
          )}
        </div>
      )}
    </>
  );
}
