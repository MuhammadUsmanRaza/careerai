import Flashes from "../Flashes";
import Brand from "./Brand";

/** Split-screen layout for the login and registration pages. */
export default function AuthLayout({ children }) {
  return (
    <main className="auth-wrap">
      <div className="auth-form-col">
        <Brand className="auth-brand" />
        <div className="auth-card">
          <Flashes />
          {children}
        </div>
        <small className="auth-foot">Your data stays private to your account.</small>
      </div>
      <div className="auth-side" aria-hidden="true">
        <div className="auth-orb o1" /><div className="auth-orb o2" />
        <div className="auth-side-inner rise">
          <span className="eyebrow">AI career studio</span>
          <p className="side-title">Your next role starts with <em>one honest assessment.</em></p>
          <div className="auth-stack">
            <div className="auth-float f1">
              <div className="ring"><span>82</span></div>
              <div><div className="t">Resume score</div><div className="s">Strong structure · add measurable results</div></div>
            </div>
            <div className="auth-float f2">
              <span className="ico"><i className="bi bi-chat-square-text" /></span>
              <div><div className="t">Interview answer · 78/100</div><div className="s">Clear and relevant — mention performance.</div></div>
            </div>
            <div className="auth-float f3">
              <span className="ico g"><i className="bi bi-briefcase" /></span>
              <div><div className="t">Data Analyst</div><div className="s">86% skill match · 2 skills to learn</div></div>
            </div>
          </div>
          <ul className="auth-points">
            <li><i className="bi bi-check2-circle" />Resume scoring with specific, actionable fixes</li>
            <li><i className="bi bi-check2-circle" />Realistic mock interviews, scored answer by answer</li>
            <li><i className="bi bi-check2-circle" />Careers, job matches and roadmaps built on your skills</li>
          </ul>
        </div>
      </div>
    </main>
  );
}
