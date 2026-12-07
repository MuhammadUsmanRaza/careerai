/* Resume Builder editor.
 * Holds the resume as one object (the same shape the API validates), keeps the form and the live
 * preview in sync, autosaves to the server and calls the AI writing assistant. All AI requests go
 * to the server; the AI key never reaches the browser. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { usePageTitle } from "../../components/layout/PageContext";
import { BulletList, DateTime, ErrorState, PageLoader, ScoreBadge } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import "../../styles/resume-preview.css";

const BLANK = {
  education: { degree: "", institution: "", field: "", start: "", end: "", current: false, grade: "" },
  experience: { job_title: "", company: "", location: "", start: "", end: "", current: false, responsibilities: "", achievements: "" },
  skills: { name: "", category: "technical", level: "" },
  projects: { title: "", description: "", technologies: "", url: "" },
  certifications: { name: "", issuer: "", issue_date: "", url: "" },
};
const LIST_TITLES = { education: "Education", experience: "Experience", skills: "Skill", projects: "Project", certifications: "Certification" };
const STEP_LABELS = ["Template", "Personal", "Education", "Experience", "Skills", "Projects", "Certifications", "Finish"];
const LIST_STEPS = [
  [2, "education", "Education", "mortarboard"], [3, "experience", "Work experience", "briefcase"],
  [4, "skills", "Skills", "tags"], [5, "projects", "Projects", "kanban"], [6, "certifications", "Certifications", "patch-check"],
];

// Field specs for each repeating section. `ai` names the writing-assistant field for textareas.
const ENTRY_FIELDS = {
  education: [
    { f: "degree", label: "Degree *", col: "col-md-6", max: 150, ph: "BS Computer Science" },
    { f: "institution", label: "Institution *", col: "col-md-6", max: 160 },
    { f: "field", label: "Field of study", col: "col-md-6", max: 120 },
    { f: "grade", label: "CGPA / grade", col: "col-md-6", max: 40, ph: "3.6/4.0" },
    { f: "start", label: "Start", col: "col-6 col-md-4", type: "month" },
    { f: "end", label: "End", col: "col-6 col-md-4", type: "month" },
    { f: "current", label: "Currently studying", col: "col-md-4", type: "checkbox" },
  ],
  experience: [
    { f: "job_title", label: "Job title *", col: "col-md-6", max: 120 },
    { f: "company", label: "Company *", col: "col-md-6", max: 150 },
    { f: "location", label: "Location", col: "col-md-4", max: 120 },
    { f: "start", label: "Start", col: "col-6 col-md-3", type: "month" },
    { f: "end", label: "End", col: "col-6 col-md-3", type: "month" },
    { f: "current", label: "Current", col: "col-md-2", type: "checkbox" },
    { f: "responsibilities", label: "Responsibilities (one per line)", col: "col-12", type: "textarea", rows: 3, max: 3000, ai: "responsibilities" },
    { f: "achievements", label: "Achievements (one per line)", col: "col-12", type: "textarea", rows: 2, max: 2000, ai: "achievements" },
  ],
  skills: [
    { f: "name", label: "Skill *", col: "col-md-5", max: 60 },
    { f: "category", label: "Type", col: "col-6 col-md-3", type: "select", options: [["technical", "Technical"], ["soft", "Soft skill"], ["language", "Language"]] },
    { f: "level", label: "Proficiency", col: "col-6 col-md-4", type: "select", options: "levels" },
  ],
  projects: [
    { f: "title", label: "Project title *", col: "col-md-6", max: 150 },
    { f: "url", label: "Project URL", col: "col-md-6", type: "url", max: 255, ph: "https://github.com/…" },
    { f: "technologies", label: "Technologies used", col: "col-12", max: 300, ph: "Python, Flask, MySQL" },
    { f: "description", label: "Description", col: "col-12", type: "textarea", rows: 3, max: 2000, ai: "project" },
  ],
  certifications: [
    { f: "name", label: "Certification *", col: "col-md-6", max: 150 },
    { f: "issuer", label: "Issuing organisation", col: "col-md-6", max: 150 },
    { f: "issue_date", label: "Issue date", col: "col-md-4", type: "month" },
    { f: "url", label: "Credential URL", col: "col-md-8", type: "url", max: 255, ph: "https://…" },
  ],
};

// ------------------------------------------------------------------ helpers
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtMonth(v) {
  const m = /^(\d{4})-(\d{2})$/.exec(v || "");
  return m ? `${MONTHS[parseInt(m[2], 10) - 1]} ${m[1]}` : (v || "");
}
function dateRange(e) {
  const s = fmtMonth(e.start), end = e.current ? "Present" : fmtMonth(e.end);
  return s && end ? `${s} – ${end}` : (s || end);
}
const lines = (text) => (text || "").split("\n").map((l) => l.trim().replace(/^[-•*·]\s*/, "")).filter(Boolean);
const paras = (text) => (text || "").split("\n").filter((x) => x.trim());
const filled = (list) => list.filter((e) => Object.entries(e).some(([k, v]) => !["category", "level", "current"].includes(k) && v));

// ------------------------------------------------------------------ preview
function Preview({ state }) {
  const p = state.personal;
  const contact = [p.email, p.phone, p.address, p.linkedin_url, p.portfolio_url].filter(Boolean);
  const Section = ({ title, children }) => <div className="rp-section"><h3 className="rp-heading">{title}</h3>{children}</div>;
  const Row = ({ title, dates }) => <div className="rp-row"><div className="rp-title">{title}</div>{dates && <div className="rp-date">{dates}</div>}</div>;
  const Bullets = ({ items }) => (items.length ? <ul>{items.map((l, i) => <li key={i}>{l}</li>)}</ul> : null);
  const exp = filled(state.experience), edu = filled(state.education), prj = filled(state.projects);
  const sk = filled(state.skills), cert = filled(state.certifications);

  return (
    <div className={`resume-paper tpl-${state.template}`} aria-live="polite">
      <div className="rp-header">
        <h2 className="rp-name">{p.full_name || <span className="rp-empty">Your name</span>}</h2>
        {state.target_role && <div className="rp-headline">{state.target_role}</div>}
        {contact.length > 0 && <div className="rp-contact">{contact.map((c, i) => <span key={i}>{c}</span>)}</div>}
      </div>
      {p.summary && <Section title="Professional Summary">{paras(p.summary).map((x, i) => <p key={i}>{x}</p>)}</Section>}
      {exp.length > 0 && <Section title="Experience">{exp.map((e, i) => (
        <div className="rp-entry" key={i}>
          <Row title={`${e.job_title}${e.company ? ` — ${e.company}` : ""}`} dates={dateRange(e)} />
          {e.location && <div className="rp-sub">{e.location}</div>}
          <Bullets items={lines(e.responsibilities)} />
          {lines(e.achievements).length > 0 && <><p><strong>Key achievements</strong></p><Bullets items={lines(e.achievements)} /></>}
        </div>))}</Section>}
      {edu.length > 0 && <Section title="Education">{edu.map((e, i) => (
        <div className="rp-entry" key={i}>
          <Row title={`${e.degree}${e.field ? ` in ${e.field}` : ""}`} dates={dateRange(e)} />
          <div className="rp-sub">{e.institution}{e.grade && `  ·  Grade: ${e.grade}`}</div>
        </div>))}</Section>}
      {prj.length > 0 && <Section title="Projects">{prj.map((e, i) => (
        <div className="rp-entry" key={i}>
          <div className="rp-title">{e.title}</div>
          {e.technologies && <div className="rp-sub">Technologies: {e.technologies}</div>}
          {paras(e.description).map((x, j) => <p key={j}>{x}</p>)}
          {e.url && <div className="rp-sub">{e.url}</div>}
        </div>))}</Section>}
      {sk.length > 0 && <Section title="Skills">{[["technical", "Technical skills"], ["soft", "Soft skills"], ["language", "Languages"]].map(([cat, label]) => {
        const items = sk.filter((s) => s.category === cat);
        return items.length ? <p key={cat}><strong>{label}:</strong> {items.map((s) => s.name + (s.level ? ` (${s.level})` : "")).join(", ")}</p> : null;
      })}</Section>}
      {cert.length > 0 && <Section title="Certifications">{cert.map((c, i) => (
        <div className="rp-entry" key={i}>
          <p><strong>{c.name}</strong>{c.issuer && ` — ${c.issuer}`}{c.issue_date && ` (${fmtMonth(c.issue_date)})`}</p>
          {c.url && <div className="rp-sub">Credential: {c.url}</div>}
        </div>))}</Section>}
    </div>
  );
}

function Checklist({ state }) {
  const p = state.personal;
  const items = [
    [!!p.full_name, "Full name"], [!!(p.email || p.phone), "Contact details"], [!!p.summary, "Professional summary"],
    [state.experience.length > 0 || state.projects.length > 0, "Experience or projects"],
    [state.education.length > 0, "Education"], [state.skills.length >= 3, "At least 3 skills"],
  ];
  return <ul className="list-check info mb-3">{items.map(([ok, label]) => <li key={label} className={ok ? "" : "text-muted"}>{ok ? "✓" : "○"} {label}</li>)}</ul>;
}

// ------------------------------------------------------------------ AI writing assistant
function AiField({ suggestion, onAsk, onAccept, onDiscard }) {
  const busy = suggestion && suggestion.loading;
  return (
    <>
      <div className="d-flex flex-wrap gap-1 mt-1">
        <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => onAsk("improve")}><i className="bi bi-stars me-1" />Improve wording</button>
        <button type="button" className="btn btn-light btn-sm" disabled={busy} onClick={() => onAsk("grammar")}><i className="bi bi-spellcheck me-1" />Fix grammar</button>
      </div>
      {suggestion && (
        <div className="ai-suggestion small">
          {suggestion.loading ? (
            <><span className="spinner-border spinner-border-sm text-primary me-2" />The AI is {suggestion.mode === "grammar" ? "checking grammar" : "improving your wording"}…</>
          ) : suggestion.error ? (
            <><span className="text-danger"><i className="bi bi-exclamation-octagon me-1" />{suggestion.error}</span>
              <button type="button" className="btn btn-link btn-sm p-0 ms-2" onClick={onDiscard}>Close</button></>
          ) : (
            <>
              <div className="fw-semibold mb-1"><i className="bi bi-stars text-purple me-1" />Suggestion — review before accepting</div>
              <pre>{suggestion.result.suggestion}</pre>
              {suggestion.result.new_numbers && suggestion.result.new_numbers.length > 0 && (
                <div className="alert alert-warning py-1 px-2 mb-2"><i className="bi bi-exclamation-triangle me-1" />This suggestion contains numbers you did not write
                  ({suggestion.result.new_numbers.join(", ")}). Only accept it if they are true.</div>
              )}
              {suggestion.result.notes && suggestion.result.notes.length > 0 && (
                <ul className="mb-2 ps-3 text-muted">{suggestion.result.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              )}
              <div className="d-flex gap-2">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onAccept(suggestion.result.suggestion)}>Accept</button>
                <button type="button" className="btn btn-light btn-sm" onClick={onDiscard}>Discard</button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ one repeating-section entry
function EntryCard({ listKey, index, count, entry, levels, onChange, onMove, onRemove, aiProps }) {
  return (
    <div className="entry-card">
      <div className="d-flex justify-content-between align-items-center mb-2">
        <strong className="small">{LIST_TITLES[listKey]} {index + 1}</strong>
        <div className="btn-group btn-group-sm">
          <button type="button" className="btn btn-light" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)}><i className="bi bi-arrow-up" /></button>
          <button type="button" className="btn btn-light" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}><i className="bi bi-arrow-down" /></button>
          <button type="button" className="btn btn-light text-danger" aria-label="Remove" onClick={onRemove}><i className="bi bi-trash" /></button>
        </div>
      </div>
      <div className={`row g-2 ${listKey === "skills" ? "align-items-end" : ""}`}>
        {ENTRY_FIELDS[listKey].map((spec) => {
          const id = `${listKey}-${index}-${spec.f}`;
          const value = entry[spec.f] == null ? "" : entry[spec.f];
          if (spec.type === "checkbox") {
            return (
              <div key={spec.f} className={`${spec.col} d-flex align-items-end`}>
                <div className="form-check mb-1">
                  <input className="form-check-input" type="checkbox" id={id} checked={!!entry[spec.f]} onChange={(e) => onChange(spec.f, e.target.checked)} />
                  <label className="form-check-label small" htmlFor={id}>{spec.label}</label>
                </div>
              </div>
            );
          }
          let input;
          if (spec.type === "select") {
            const options = spec.options === "levels" ? [["", "—"], ...levels.map((l) => [l, l])] : spec.options;
            input = <select className="form-select form-select-sm" id={id} value={value} onChange={(e) => onChange(spec.f, e.target.value)}>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
          } else if (spec.type === "textarea") {
            input = <textarea className="form-control form-control-sm" id={id} rows={spec.rows} maxLength={spec.max} value={value} onChange={(e) => onChange(spec.f, e.target.value)} />;
          } else {
            const disabled = spec.f === "end" && !!entry.current;
            input = <input type={spec.type || "text"} className="form-control form-control-sm" id={id} maxLength={spec.max} placeholder={spec.ph}
                           value={disabled ? "" : value} disabled={disabled} onChange={(e) => onChange(spec.f, e.target.value)} />;
          }
          return (
            <div key={spec.f} className={`${spec.col} ${spec.ai ? "ai-field" : ""}`}>
              <label className="form-label small" htmlFor={id}>{spec.label}</label>
              {input}
              {spec.ai && <AiField {...aiProps(spec.f, spec.ai)} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ page
export default function BuilderEdit() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { appInfo } = useAuth();
  const { notify, withLoading } = useUi();
  const { data, error, loading } = useApi(`/builder/${id}`);

  const [resume, setResume] = useState(null);
  const resumeRef = useRef(null);
  const [savedTitle, setSavedTitle] = useState("");
  const [status, setStatus] = useState({ kind: "ok", text: "All changes saved" });
  const [saveErrors, setSaveErrors] = useState(null);
  const [step, setStep] = useState(location.hash === "#feedback" ? 7 : 0);
  const [suggestions, setSuggestions] = useState({});
  const [skillBox, setSkillBox] = useState(null);
  usePageTitle(savedTitle ? `Edit · ${savedTitle}` : "Resume Builder", "Resume Builder");

  // Revisions make saving race-free: edits typed while a save is in flight keep the page "dirty"
  // and trigger another save, and overlapping save() calls wait for the running one.
  const rev = useRef(0), savedRev = useRef(0), inflight = useRef(null), timer = useRef(null);
  const isDirty = () => rev.current !== savedRev.current;

  useEffect(() => {
    if (!data) return;
    resumeRef.current = data.resume;
    setResume(data.resume);
    setSavedTitle(data.resume.title);
  }, [data]);

  const doSave = useCallback(async () => {
    const sending = rev.current;
    setStatus({ kind: "busy", text: "Saving…" });
    try {
      await api.put(`/builder/${id}`, resumeRef.current);
      savedRev.current = Math.max(savedRev.current, sending);
      setSaveErrors(null);
      setSavedTitle(resumeRef.current.title);
      if (isDirty()) {
        setStatus({ kind: "dirty", text: "Unsaved changes" });
        clearTimeout(timer.current);
        timer.current = setTimeout(() => saveRef.current(), 1000);
      } else {
        setStatus({ kind: "ok", text: `Saved at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` });
      }
      return true;
    } catch (err) {
      setStatus({ kind: "error", text: "Not saved" });
      setSaveErrors({ message: err.message, details: Array.isArray(err.errors) ? err.errors : [] });
      return false;
    }
  }, [id]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current) {
      await inflight.current;
      return isDirty() ? saveRef.current() : true;
    }
    inflight.current = doSave();
    try { return await inflight.current; } finally { inflight.current = null; }
  }, [doSave]);
  const saveRef = useRef(save);
  saveRef.current = save;

  // Warn before closing the tab with unsaved edits; save them when leaving the page in-app.
  useEffect(() => {
    const onUnload = (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      clearTimeout(timer.current);
      if (isDirty() && resumeRef.current) saveRef.current();
    };
  }, []);

  // Scroll to the AI feedback card when opened from the analysis page
  useEffect(() => {
    if (resume && location.hash === "#feedback") document.getElementById("feedback")?.scrollIntoView({ behavior: "smooth" });
  }, [resume !== null, location.hash]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || (!error && !resume)) return <PageLoader />;
  if (error) return <ErrorState error={error} />;

  // ------------------------------------------------ state updates
  const update = (fn) => {
    const next = fn(resumeRef.current);
    resumeRef.current = next;
    setResume(next);
    rev.current += 1;
    setStatus({ kind: "dirty", text: "Unsaved changes" });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => saveRef.current(), 2500);
  };
  const setTop = (key, value) => update((s) => ({ ...s, [key]: value }));
  const setPersonal = (key, value) => update((s) => ({ ...s, personal: { ...s.personal, [key]: value } }));
  const setEntry = (listKey, index, f, value) => update((s) => ({
    ...s,
    [listKey]: s[listKey].map((e, i) => {
      if (i !== index) return e;
      const next = { ...e, [f]: value };
      if (f === "current" && value) next.end = "";
      return next;
    }),
  }));
  const structural = (listKey, fn) => {
    // entry indexes shift, so open AI suggestions for this list no longer line up
    setSuggestions((sug) => Object.fromEntries(Object.entries(sug).filter(([k]) => !k.startsWith(`${listKey}:`))));
    update((s) => ({ ...s, [listKey]: fn([...s[listKey]]) }));
  };
  const addEntry = (listKey) => {
    structural(listKey, (arr) => [...arr, { ...BLANK[listKey] }]);
    setTimeout(() => {
      const el = document.getElementById(`${listKey}-${resumeRef.current[listKey].length - 1}-${ENTRY_FIELDS[listKey][0].f}`);
      if (el) el.focus();
    }, 0);
  };
  const moveEntry = (listKey, index, delta) => structural(listKey, (arr) => {
    const to = index + delta;
    [arr[index], arr[to]] = [arr[to], arr[index]];
    return arr;
  });
  const removeEntry = (listKey, index) => structural(listKey, (arr) => arr.filter((_, i) => i !== index));

  const goStep = (n) => {
    setStep(Math.max(0, Math.min(STEP_LABELS.length - 1, n)));
    if (isDirty()) save();
  };

  // ------------------------------------------------ AI writing assistant
  const aiContext = (field, listKey, index) => {
    const s = resumeRef.current;
    if (field === "summary") {
      return {
        "target role": s.target_role,
        skills: s.skills.map((x) => x.name).join(", "),
        experience: s.experience.map((e) => `${e.job_title} at ${e.company}`).join("; "),
        education: s.education.map((e) => `${e.degree} ${e.field ? `in ${e.field}` : ""}, ${e.institution}`).join("; "),
      };
    }
    const e = s[listKey][index];
    if (listKey === "experience") return { "job title": e.job_title, company: e.company };
    return { "project title": e.title, technologies: e.technologies };
  };
  const aiProps = (key, aiField, getText, setText, listKey, index) => ({
    suggestion: suggestions[key],
    onDiscard: () => setSuggestions((sug) => { const { [key]: _, ...rest } = sug; return rest; }),
    onAccept: (text) => {
      setText(text);
      setSuggestions((sug) => { const { [key]: _, ...rest } = sug; return rest; });
    },
    onAsk: async (mode) => {
      setSuggestions((sug) => ({ ...sug, [key]: { loading: true, mode } }));
      try {
        const result = await api.post(`/builder/${id}/ai/improve`, { field: aiField, mode, text: getText(), context: aiContext(aiField, listKey, index) });
        setSuggestions((sug) => ({ ...sug, [key]: { result } }));
      } catch (err) {
        setSuggestions((sug) => ({ ...sug, [key]: { error: err.message } }));
      }
    },
  });
  const entryAiProps = (listKey, index) => (f, aiField) => aiProps(
    `${listKey}:${index}:${f}`, aiField,
    () => resumeRef.current[listKey][index][f] || "",
    (text) => setEntry(listKey, index, f, text), listKey, index,
  );

  const suggestSkills = async () => {
    if (isDirty() && !(await save())) return;
    setSkillBox({ loading: true });
    try {
      const res = await api.post(`/builder/${id}/ai/skills`);
      setSkillBox({ skills: res.skills, added: [] });
    } catch (err) {
      setSkillBox({ error: err.message });
    }
  };
  const addSuggestedSkill = (i) => {
    const s = skillBox.skills[i];
    update((st) => ({ ...st, skills: [...st.skills, { name: s.name, category: s.category, level: "" }] }));
    setSkillBox((b) => ({ ...b, added: [...b.added, i] }));
  };

  // ------------------------------------------------ PDF + analysis (save first)
  const saveFirst = async () => {
    if (isDirty() || inflight.current) {
      if (!(await save())) { window.scrollTo({ top: 0, behavior: "smooth" }); return false; }
    }
    return true;
  };
  const downloadPdf = async () => {
    if (!(await saveFirst())) return;
    try {
      const res = await withLoading("Generating your PDF…", () => api.post(`/builder/${id}/pdf`));
      if (res.warning) notify(res.warning, "warning");
      window.location.assign(res.download_url);
    } catch (err) { notify(err.message, "danger"); }
  };
  const analyse = async () => {
    if (!(await saveFirst())) return;
    try {
      const res = await withLoading(`Generating the PDF and analysing it with ${appInfo.ai_provider}…`, () => api.post(`/builder/${id}/analyze`));
      notify(res.message || res.warning, res.warning ? "warning" : "success");
      navigate(`/resume/${res.resume_id}`);
    } catch (err) { notify(err.message, "danger"); }
  };

  const STATUS = {
    ok: ["check-circle", "text-success"], busy: ["arrow-repeat", "text-muted"],
    dirty: ["pencil", "text-warning"], error: ["exclamation-triangle", "text-danger"],
  };
  const { analysis, meta, templates, skill_levels: levels } = data;
  const s = resume;
  const personalInput = (key, label, props = {}) => (
    <div className="col-md-6 mb-3"><label className="form-label" htmlFor={`p-${key}`}>{label}</label>
      <input className="form-control" id={`p-${key}`} value={s.personal[key] || ""} onChange={(e) => setPersonal(key, e.target.value)} {...props} /></div>
  );

  return (
    <>
      <div className="page-header">
        <div className="min-w-0">
          <h1 className="text-truncate">{savedTitle}</h1>
          <p><span className={`save-status ${STATUS[status.kind][1]}`}><i className={`bi bi-${STATUS[status.kind][0]} me-1`} />{status.text}</span></p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <Link to="/builder" className="btn btn-light"><i className="bi bi-arrow-left me-1" />My resumes</Link>
          <button type="button" className="btn btn-light" onClick={save}><i className="bi bi-floppy me-1" />Save</button>
          <button type="button" className="btn btn-soft" onClick={analyse}><i className="bi bi-clipboard-data me-1" />Analyse with AI</button>
          <button type="button" className="btn btn-primary" onClick={downloadPdf}><i className="bi bi-file-earmark-pdf me-1" />Download PDF</button>
        </div>
      </div>

      {saveErrors && (
        <div className="alert alert-danger" role="alert">
          <strong>{saveErrors.message}</strong>
          {saveErrors.details.length > 0 && <ul className="mb-0 mt-1">{saveErrors.details.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        </div>
      )}

      <div className="row g-4">
        {/* ====================== FORM ====================== */}
        <div className="col-xl-6">
          <div className="card">
            <div className="card-header">
              <nav className="builder-steps" aria-label="Resume steps">
                {STEP_LABELS.map((label, i) => (
                  <button key={label} type="button" className={`nav-link ${step === i ? "active" : ""}`} onClick={() => goStep(i)}>{i + 1}. {label}</button>
                ))}
              </nav>
            </div>
            <div className="card-body">
              {step === 0 && (
                <section>
                  <h2 className="h5 mb-3">Template &amp; basics</h2>
                  <div className="row g-2 mb-3">
                    {templates.map((t) => (
                      <div className="col-sm-6" key={t.slug}>
                        <input type="radio" className="btn-check" name="template" id={`t-${t.slug}`} value={t.slug}
                               checked={s.template === t.slug} onChange={() => setTop("template", t.slug)} />
                        <label className="btn btn-light w-100 text-start p-3 h-100" htmlFor={`t-${t.slug}`}>
                          <span className="d-inline-block rounded-circle me-1 align-middle" style={{ width: 12, height: 12, background: t.accent_color }} />
                          <strong>{t.name}</strong>{t.is_ats_friendly && <> <span className="badge bg-success">ATS</span></>}
                          <div className="small text-muted fw-normal mt-1">{t.description}</div>
                        </label>
                      </div>
                    ))}
                  </div>
                  <div className="row">
                    <div className="col-md-6 mb-3"><label className="form-label" htmlFor="f-title">Resume name *</label>
                      <input className="form-control" id="f-title" maxLength={120} required value={s.title} onChange={(e) => setTop("title", e.target.value)} /></div>
                    <div className="col-md-6 mb-3"><label className="form-label" htmlFor="f-role">Target role / headline</label>
                      <input className="form-control" id="f-role" maxLength={120} placeholder="e.g. Junior Python Developer"
                             value={s.target_role || ""} onChange={(e) => setTop("target_role", e.target.value)} /></div>
                  </div>
                </section>
              )}

              {step === 1 && (
                <section>
                  <h2 className="h5 mb-3">Personal information</h2>
                  <div className="row">
                    {personalInput("full_name", "Full name *", { maxLength: 120, required: true })}
                    {personalInput("email", "Email", { type: "email", maxLength: 255 })}
                    {personalInput("phone", "Phone", { maxLength: 40 })}
                    {personalInput("address", "Address / city", { maxLength: 200 })}
                    {personalInput("linkedin_url", "LinkedIn URL", { type: "url", maxLength: 255, placeholder: "https://linkedin.com/in/…" })}
                    {personalInput("portfolio_url", "Portfolio / GitHub URL", { type: "url", maxLength: 255, placeholder: "https://…" })}
                    <div className="col-12 mb-3 ai-field"><label className="form-label" htmlFor="p-summary">Professional summary</label>
                      <textarea className="form-control" id="p-summary" rows={4} maxLength={2000} value={s.personal.summary || ""}
                                onChange={(e) => setPersonal("summary", e.target.value)}
                                placeholder="2–4 sentences about who you are, your strongest skills and what you are looking for." />
                      <AiField {...aiProps("summary", "summary", () => resumeRef.current.personal.summary || "", (text) => setPersonal("summary", text))} />
                    </div>
                  </div>
                </section>
              )}

              {LIST_STEPS.filter(([n]) => n === step).map(([, key, label, icon]) => (
                <section key={key}>
                  <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                    <h2 className="h5 mb-0"><i className={`bi bi-${icon} me-2 text-purple`} />{label}</h2>
                    <div className="d-flex gap-2">
                      {key === "skills" && (
                        <button type="button" className="btn btn-soft btn-sm" disabled={skillBox && skillBox.loading} onClick={suggestSkills}>
                          <i className="bi bi-stars me-1" />Suggest skills from my resume</button>
                      )}
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => addEntry(key)}><i className="bi bi-plus-lg me-1" />Add</button>
                    </div>
                  </div>
                  {key === "skills" && (
                    <>
                      {skillBox && (
                        <div className="mb-3">
                          {skillBox.loading ? (
                            <div className="ai-suggestion small"><span className="spinner-border spinner-border-sm text-primary me-2" />Reading your resume for demonstrated skills…</div>
                          ) : skillBox.error ? (
                            <div className="ai-suggestion small text-danger">{skillBox.error}</div>
                          ) : !skillBox.skills.length ? (
                            <div className="ai-suggestion small">No additional skills found in your resume text — your skills section already covers it.</div>
                          ) : (
                            <div className="ai-suggestion small">
                              <div className="fw-semibold mb-2"><i className="bi bi-stars text-purple me-1" />Skills your resume demonstrates — add only those you genuinely have</div>
                              {skillBox.skills.map((sk, i) => {
                                const added = skillBox.added.includes(i);
                                return (
                                  <div key={sk.name} className="d-flex align-items-start gap-2 mb-2">
                                    <button type="button" className="btn btn-soft btn-sm" disabled={added} onClick={() => addSuggestedSkill(i)}>{added ? "✓" : "+"} {sk.name}</button>
                                    <span className="text-muted">{sk.evidence}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                      <p className="small text-muted">Group skills as technical, soft or languages. Suggestions only include skills your own resume text demonstrates.</p>
                    </>
                  )}
                  {key === "experience" && <p className="small text-muted">Write one responsibility or achievement per line — each line becomes a bullet.</p>}
                  {s[key].map((entry, index) => (
                    <EntryCard key={index} listKey={key} index={index} count={s[key].length} entry={entry} levels={levels}
                               onChange={(f, v) => setEntry(key, index, f, v)} onMove={(d) => moveEntry(key, index, d)}
                               onRemove={() => removeEntry(key, index)} aiProps={entryAiProps(key, index)} />
                  ))}
                  {!s[key].length && <p className="small text-muted mb-0">Nothing added yet — click <strong>Add</strong>. Empty sections are left out of the resume.</p>}
                </section>
              ))}

              {step === 7 && (
                <section>
                  <h2 className="h5 mb-3">Finish</h2>
                  <Checklist state={s} />
                  <div className="d-flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary" onClick={downloadPdf}><i className="bi bi-file-earmark-pdf me-1" />Save &amp; download PDF</button>
                    <button type="button" className="btn btn-soft" onClick={analyse}><i className="bi bi-clipboard-data me-1" />Analyse with AI Resume Analyzer</button>
                  </div>
                  <p className="small text-muted mt-3 mb-0">The analysis uses the generated PDF, exactly as an employer would receive it.
                    Its suggestions appear below so you can update your resume.</p>
                </section>
              )}

              <div className="d-flex justify-content-between mt-4 pt-3 border-top">
                <button type="button" className="btn btn-light" disabled={step === 0} onClick={() => goStep(step - 1)}><i className="bi bi-arrow-left me-1" />Back</button>
                <button type="button" className={`btn btn-primary ${step === STEP_LABELS.length - 1 ? "invisible" : ""}`} onClick={() => goStep(step + 1)}>
                  Next<i className="bi bi-arrow-right ms-1" /></button>
              </div>
            </div>
          </div>

          {analysis && (
            <div className="card mt-4" id="feedback">
              <div className="card-header d-flex justify-content-between align-items-center">
                <span><i className="bi bi-clipboard-data me-2 text-purple" />AI feedback from your last analysis</span>
                <ScoreBadge score={analysis.overall_score} suffix="/100" />
              </div>
              <div className="card-body">
                <p className="small text-muted">Analysed <DateTime value={analysis.created_at} />. Edit the form to apply these suggestions, then analyse again to compare.</p>
                <h3 className="small-caps">Suggested improvements</h3>
                <div className="small"><BulletList items={analysis.improvements} kind="tip" /></div>
                {analysis.weaknesses && analysis.weaknesses.length > 0 && (
                  <><h3 className="small-caps mt-3">Weaknesses</h3><div className="small"><BulletList items={analysis.weaknesses} kind="bad" /></div></>
                )}
                {analysis.missing_skills && analysis.missing_skills.length > 0 && (
                  <><h3 className="small-caps mt-3">Skills employers may expect</h3>
                    <p className="small text-muted mb-1">Only add a skill if you genuinely have it.</p>
                    {analysis.missing_skills.map((sk) => <span key={sk} className="chip chip-warning">{sk}</span>)}</>
                )}
                {meta.analysis_resume_id && <div className="mt-2"><Link to={`/resume/${meta.analysis_resume_id}`} className="small">Full analysis report →</Link></div>}
              </div>
            </div>
          )}
        </div>

        {/* ====================== PREVIEW ====================== */}
        <div className="col-xl-6">
          <div className="position-sticky" style={{ top: 90 }}>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <span className="small-caps"><i className="bi bi-eye me-1" />Live preview</span>
              <span className="small text-muted">The PDF uses the same template styling.</span>
            </div>
            <div className="preview-wrap" tabIndex={0} role="region" aria-label="Live resume preview"><Preview state={s} /></div>
          </div>
        </div>
      </div>
    </>
  );
}
