/** Small presentational components shared by many pages (ported from the old template macros). */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SCORE_COLORS, formatDateTime, scoreClass } from "../lib/format";

const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animated number that counts up from 0 (static when the user prefers reduced motion). */
export function CountUp({ value, duration = 1100 }) {
  const target = typeof value === "number" ? value : null;
  const [shown, setShown] = useState(target === null || reducedMotion() ? value : 0);
  useEffect(() => {
    if (target === null || reducedMotion() || !target) { setShown(value); return undefined; }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, value, duration]);
  return <>{shown}</>;
}

export function ScoreRing({ score, label = "/ 100", size = "" }) {
  const color = SCORE_COLORS[scoreClass(score)];
  const has = score !== null && score !== undefined;
  return (
    <div className={`score-ring ${size}`} style={{ "--value": score || 0, "--color": color }}
         role="img" aria-label={`Score ${has ? score : "not available"} out of 100`}>
      <div className="score-text"><strong>{has ? <CountUp value={score} /> : "—"}</strong><span>{label}</span></div>
    </div>
  );
}

export function ScoreBar({ label, value }) {
  return (
    <div className="mb-3">
      <div className="d-flex justify-content-between small mb-1">
        <span className="fw-semibold">{label}</span><span className="text-muted">{value ?? "—"}/100</span>
      </div>
      <div className="progress"><div className={`progress-bar bg-${scoreClass(value)}`} style={{ width: `${value || 0}%` }} /></div>
    </div>
  );
}

export function ScoreBadge({ score, suffix = "", className = "" }) {
  if (score === null || score === undefined) return <>—</>;
  return <span className={`badge bg-${scoreClass(score)} ${className}`}>{score}{suffix}</span>;
}

export function BulletList({ items, kind = "info", empty = "Nothing reported." }) {
  if (!items || !items.length) return <p className="text-muted small mb-0">{empty}</p>;
  return <ul className={`list-check ${kind}`}>{items.map((i, n) => <li key={n}>{i}</li>)}</ul>;
}

export function ResourceLinks({ resources }) {
  return (resources || []).map((r, n) => (
    <a key={n} href={r.url} target="_blank" rel="noopener noreferrer" className={`chip ${r.verified ? "chip-success" : ""} text-decoration-none`}
       title={r.verified ? "Verified resource from the CareerAI catalogue" : "AI suggestion — opens a web search"}>
      <i className={`bi ${r.verified ? "bi-patch-check-fill" : "bi-search"}`} />{r.title}
      {r.provider && r.verified && <span className="opacity-75 fw-normal"> · {r.provider}</span>}
    </a>
  ));
}

export function EmptyState({ icon, children, className = "" }) {
  return <div className={`empty-state ${className}`}><i className={`bi bi-${icon}`} />{children}</div>;
}

export function PageHeader({ title, subtitle, children, titleClass = "" }) {
  return (
    <div className="page-header">
      <div className="min-w-0"><h1 className={titleClass}>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      {children && <div className="d-flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** A server (UTC) time shown in the viewer's own time zone; the ISO value stays as the tooltip. */
export function DateTime({ value }) {
  if (!value) return <>—</>;
  return <time dateTime={value} title={value}>{formatDateTime(value)}</time>;
}

export function PageLoader() {
  return (
    <div className="d-flex justify-content-center align-items-center py-5" role="status">
      <div className="spinner-border text-primary" /><span className="visually-hidden">Loading…</span>
    </div>
  );
}

/** Error shown inside a page when its data could not be loaded. */
export function ErrorState({ error }) {
  const status = error && error.status;
  const title = status === 404 ? "Not found" : status === 403 ? "Access denied" : "Something went wrong";
  return (
    <div className="text-center py-5 rise">
      <div className="error-code mb-2">{status || "!"}</div>
      <h1 className="mb-3 fw-semibold" style={{ fontSize: "2rem", letterSpacing: "-.04em" }}>{title}</h1>
      <p className="text-muted mb-4">{error ? error.message : "Please try again."}</p>
      <Link to="/" className="btn btn-primary">Home</Link>
    </div>
  );
}

/** Pointer-following spotlight on cards (the CSS lives in motion.css). */
export function useSpotlight() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, []);
  return ref;
}
