import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import Chart from "../../components/Chart";
import { usePageTitle } from "../../components/layout/PageContext";
import { BulletList, DateTime, ErrorState, PageHeader, PageLoader, ScoreBar, ScoreRing } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { capitalize, scoreClass, withQuery } from "../../lib/format";

export default function ResumeResult() {
  usePageTitle("Resume Analysis");
  const { id } = useParams();
  const { appInfo, refresh } = useAuth();
  const { notify, withLoading } = useUi();
  const { data, error, loading, reload } = useApi(`/resumes/${id}`);
  const [busy, setBusy] = useState(false);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { resume, analysis, built, new_skills: newSkills } = data;

  const reanalyze = async () => {
    setBusy(true);
    try {
      const res = await withLoading(`Re-analysing your resume with ${appInfo.ai_provider}…`, () => api.post(`/resumes/${id}/analyze`));
      notify(res.message, "success");
      await reload();
    } catch (err) { notify(err.message, "danger"); } finally { setBusy(false); }
  };

  const importSkills = async () => {
    try {
      const res = await api.post(`/resumes/${id}/import-skills`);
      notify(res.message, res.added ? "success" : "info");
      refresh();
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  const sections = analysis ? Object.entries(analysis.section_scores || {}) : [];
  const roadmapRole = resume.target_role || (analysis && analysis.recommended_roles && analysis.recommended_roles[0] ? analysis.recommended_roles[0].title : "");

  return (
    <>
      <PageHeader titleClass="text-break" title={resume.original_filename}
        subtitle={<>Uploaded <DateTime value={resume.uploaded_at} /> · {resume.word_count} words{resume.target_role && <> · Target: <strong>{resume.target_role}</strong></>}</>}>
        {built && <Link to={`/builder/${built.id}/edit`} className="btn btn-soft"><i className="bi bi-pencil-square me-1" />Edit in Resume Builder</Link>}
        <a href={`/api/resumes/${resume.id}/download`} className="btn btn-light"><i className="bi bi-download me-1" />Download</a>
        <button type="button" className="btn btn-primary" onClick={reanalyze} disabled={busy}>
          <i className="bi bi-arrow-repeat me-1" />{analysis ? "Re-analyse" : "Retry analysis"}
        </button>
      </PageHeader>

      {!analysis ? (
        <div className="card"><div className="card-body empty-state">
          <i className="bi bi-exclamation-circle text-warning" />
          <h2 className="h5 text-dark">This resume has not been analysed yet</h2>
          <p>The AI service could not complete the analysis. Your file and extracted text are saved — click <strong>Retry analysis</strong> above.</p>
        </div></div>
      ) : (
        <>
          {built && (
            <div className="alert alert-light border d-flex flex-wrap align-items-center gap-2 mb-4">
              <i className="bi bi-file-earmark-richtext text-purple" />
              <div className="flex-grow-1">This analysis is for “{built.title}”, built with the Resume Builder. Apply the improvements below in the
                editor; the suggestions are also shown there next to your form.</div>
              <Link to={`/builder/${built.id}/edit`} className="btn btn-primary btn-sm">Update my resume</Link>
            </div>
          )}
          <div className="row g-4 mb-4">
            <div className="col-lg-4">
              <div className="card h-100"><div className="card-body text-center p-4">
                <div className="small-caps mb-3">Overall score</div>
                <ScoreRing score={analysis.overall_score} />
                <p className="mt-3 mb-0 text-muted small">{analysis.summary}</p>
                <div className="small text-muted mt-3"><i className="bi bi-cpu me-1" />Analysed <DateTime value={analysis.created_at} /> · {analysis.model_name}</div>
              </div></div>
            </div>
            <div className="col-lg-8">
              <div className="card h-100">
                <div className="card-header"><i className="bi bi-bar-chart me-2 text-primary" />Section scores</div>
                <div className="card-body">
                  <div className="row">
                    <div className="col-md-6">{sections.map(([k, v]) => <ScoreBar key={k} label={capitalize(k)} value={v} />)}</div>
                    <div className="col-md-6">
                      {sections.length > 0 && (
                        <Chart type="radar" labels={sections.map(([k]) => capitalize(k))} values={sections.map(([, v]) => v)}
                               label="Section score" height={240} ariaLabel="Section score radar chart" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="row g-4 mb-4">
            <div className="col-md-6">
              <div className="card h-100"><div className="card-header"><i className="bi bi-hand-thumbs-up me-2 text-success" />Strengths</div>
                <div className="card-body"><BulletList items={analysis.strengths} kind="good" /></div></div>
            </div>
            <div className="col-md-6">
              <div className="card h-100"><div className="card-header"><i className="bi bi-exclamation-triangle me-2 text-danger" />Weaknesses</div>
                <div className="card-body"><BulletList items={analysis.weaknesses} kind="bad" /></div></div>
            </div>
          </div>

          <div className="row g-4 mb-4">
            <div className="col-lg-7">
              <div className="card h-100"><div className="card-header"><i className="bi bi-lightbulb me-2 text-warning" />Suggested improvements</div>
                <div className="card-body"><BulletList items={analysis.improvements} kind="tip" /></div></div>
            </div>
            <div className="col-lg-5">
              <div className="card mb-4"><div className="card-header"><i className="bi bi-puzzle me-2 text-danger" />Missing skills</div>
                <div className="card-body">
                  {(analysis.missing_skills || []).length
                    ? analysis.missing_skills.map((s) => <span key={s} className="chip chip-danger">{s}</span>)
                    : <p className="small text-muted mb-0">None reported.</p>}
                  {(analysis.missing_skills || []).length > 0 && (
                    <div className="mt-2"><Link className="btn btn-soft btn-sm" to={withQuery("/career/roadmaps", { role: roadmapRole, skills: analysis.missing_skills.join(", ") })}>
                      <i className="bi bi-signpost-split me-1" />Create a roadmap for these</Link></div>
                  )}
                </div></div>
              <div className="card"><div className="card-header"><i className="bi bi-tags me-2 text-purple" />Skills detected in your resume</div>
                <div className="card-body">
                  {(analysis.detected_skills || []).length
                    ? analysis.detected_skills.map((s) => <span key={s} className="chip chip-purple">{s}</span>)
                    : <p className="small text-muted mb-0">None detected.</p>}
                  {newSkills.length > 0 && (
                    <button type="button" className="btn btn-soft btn-sm mt-2 d-block" onClick={importSkills}>
                      <i className="bi bi-plus-circle me-1" />Add {newSkills.length} new skill(s) to my profile</button>
                  )}
                </div></div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><i className="bi bi-briefcase me-2 text-primary" />Recommended job roles</div>
            <div className="card-body">
              <div className="row g-3">
                {(analysis.recommended_roles || []).length ? analysis.recommended_roles.map((role) => (
                  <div className="col-md-6 col-xl-4" key={role.title}>
                    <div className="border rounded-4 p-3 h-100">
                      <div className="d-flex justify-content-between align-items-start mb-2">
                        <h2 className="h6 mb-0">{role.title}</h2>
                        {role.fit_score ? <span className={`badge bg-${scoreClass(role.fit_score)}`}>{role.fit_score}% fit</span> : null}
                      </div>
                      <p className="small text-muted">{role.reason}</p>
                      <div className="d-flex gap-2">
                        <Link className="btn btn-sm btn-soft" to={withQuery("/interview", { role: role.title })}>Practise interview</Link>
                        <Link className="btn btn-sm btn-light" to={withQuery("/jobs", { q: role.title.split(" ").pop() })}>Find jobs</Link>
                      </div>
                    </div>
                  </div>
                )) : <p className="small text-muted mb-0">No roles suggested.</p>}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
