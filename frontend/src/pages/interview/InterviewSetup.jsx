import { useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import Field from "../../components/Field";
import { usePageTitle } from "../../components/layout/PageContext";
import { DateTime, EmptyState, ErrorState, PageHeader, PageLoader, ScoreBadge } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { useForm } from "../../hooks/useForm";

const DIFFICULTIES = [["Easy", "emoji-smile", "Fundamentals & common questions"], ["Medium", "speedometer", "Practical scenarios & trade-offs"],
  ["Hard", "fire", "Deep reasoning & system design"]];

function StatusBadge({ interview: i }) {
  if (i.status === "completed") return <span className="badge bg-success">Completed</span>;
  if (i.status === "awaiting_report") return <span className="badge bg-warning text-dark">Report pending</span>;
  return <span className="badge bg-info">In progress · {i.answered_count}/{i.total_questions}</span>;
}

export const interviewUrl = (i) => (i.status === "in_progress" ? `/interview/${i.id}/chat` : `/interview/${i.id}/results`);

export default function InterviewSetup() {
  usePageTitle("Mock Interview", "AI Mock Interview");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { notify, withLoading } = useUi();
  const { data, error, loading, reload } = useApi("/interviews");
  const form = useForm({ job_role: (params.get("role") || "").slice(0, 120), difficulty: "Medium", total_questions: "5" });
  const { setValue } = form;
  const role = params.get("role");
  useEffect(() => { if (role) setValue("job_role", role.slice(0, 120)); }, [role, setValue]);

  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await withLoading("Preparing your first interview question…", () => form.submit((v) => api.post("/interviews", v)));
      if (res) navigate(`/interview/${res.id}/chat`);
    } catch (err) { notify(err.message, "danger"); }
  };

  const remove = async (i) => {
    if (!window.confirm("Delete this interview permanently?")) return;
    try {
      notify((await api.del(`/interviews/${i.id}`)).message, "info");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="Practise a job interview" subtitle="Answer AI-generated questions and get instant, criterion-based feedback." />
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="card">
            <div className="card-body p-4">
              <form onSubmit={onSubmit} noValidate>
                <Field label="Job role" placeholder="e.g. Python Developer" {...form.field("job_role")} />
                <div className="mb-3 mt-n2">
                  {(data ? data.roles : []).map((r) => (
                    <button key={r} type="button" className="chip border-0" onClick={() => form.setValue("job_role", r)}>{r}</button>
                  ))}
                </div>
                <label className="form-label">Difficulty</label>
                <div className="row g-2 mb-3">
                  {DIFFICULTIES.map(([value, icon, desc]) => (
                    <div className="col-md-4" key={value}>
                      <input type="radio" className="btn-check" name="difficulty" id={`diff${value}`} value={value}
                             checked={form.values.difficulty === value} onChange={() => form.setValue("difficulty", value)} />
                      <label className="btn btn-light w-100 text-start p-3 h-100" htmlFor={`diff${value}`}>
                        <i className={`bi bi-${icon} text-purple fs-5`} />
                        <div className="fw-bold mt-1">{value}</div><div className="small text-muted fw-normal">{desc}</div>
                      </label>
                    </div>
                  ))}
                </div>
                <Field as="select" label="Number of questions" options={[["3", "3 questions (quick)"], ["5", "5 questions"], ["8", "8 questions (full)"]]}
                       {...form.field("total_questions")} />
                <button type="submit" className="btn btn-primary w-100 py-2" disabled={form.submitting}><i className="bi bi-play-fill me-1" />Start interview</button>
              </form>
            </div>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="card h-100">
            <div className="card-header"><i className="bi bi-clipboard-check me-2 text-primary" />How you are evaluated</div>
            <div className="card-body">
              <ul className="list-check info">
                <li><strong>Technical knowledge</strong> (30%) — correctness and depth</li>
                <li><strong>Relevance</strong> (25%) — does the answer address the question?</li>
                <li><strong>Problem solving</strong> (20%) — reasoning and examples</li>
                <li><strong>Communication</strong> (15%) — clarity and structure</li>
                <li><strong>Confidence indicators</strong> (10%) — decisive vs. vague wording</li>
              </ul>
              <div className="alert alert-light border small mb-0">
                <i className="bi bi-info-circle me-1" />Answers are typed. CareerAI evaluates only the <em>text</em> of your answers —
                it does not analyse voice, video or facial expressions.
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card mt-4">
        <div className="card-header"><i className="bi bi-clock-history me-2 text-primary" />Interview history</div>
        {loading ? <PageLoader /> : error ? <ErrorState error={error} /> : data.history.length ? (
          <div className="table-responsive" tabIndex={0} role="region" aria-label="Interview history (table)">
            <table className="table table-hover">
              <thead><tr><th>Role</th><th>Difficulty</th><th className="d-none d-md-table-cell">Date</th><th>Status</th><th>Score</th><th className="text-end">Actions</th></tr></thead>
              <tbody>
                {data.history.map((i) => (
                  <tr key={i.id}>
                    <td className="fw-semibold">{i.job_role}</td>
                    <td><span className="badge bg-light text-dark">{i.difficulty}</span></td>
                    <td className="d-none d-md-table-cell small text-muted"><DateTime value={i.started_at} /></td>
                    <td><StatusBadge interview={i} /></td>
                    <td><ScoreBadge score={i.overall_score} suffix="/100" /></td>
                    <td className="text-end text-nowrap">
                      <Link to={interviewUrl(i)} className="btn btn-sm btn-soft me-1">{i.status === "in_progress" ? "Continue" : "Review"}</Link>
                      <button type="button" className="btn btn-sm btn-light text-danger" aria-label="Delete" onClick={() => remove(i)}><i className="bi bi-trash" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon="chat-square-dots">No interviews yet — start your first one above.</EmptyState>}
      </div>
    </>
  );
}
