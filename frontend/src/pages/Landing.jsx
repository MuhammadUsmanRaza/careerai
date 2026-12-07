import { useEffect } from "react";
import { Link, Navigate } from "react-router-dom";
import { homeFor, useAuth } from "../context/AuthContext";
import Brand from "../components/layout/Brand";
import Flashes from "../components/Flashes";
import { CountUp, ScoreRing, useSpotlight } from "../components/ui";

const MOCK_NAV = [["grid-1x2", "Dashboard"], ["file-earmark-text", "Resume Analyzer"], ["chat-square-dots", "Mock Interview"],
  ["compass", "Career Guidance"], ["briefcase", "Job Matches"], ["signpost-split", "Roadmap"]];
const MOCK_KPIS = [["Resume score", 82, "v"], ["Interviews", 6, "b"], ["Avg. score", 78, "g"], ["Skills", 14, "a"]];
const STEPS = [["person-badge", "Build your profile", "Add your education, interests and skills."],
  ["file-earmark-check", "Analyse your resume", "Get an honest score and specific fixes."],
  ["mic", "Rehearse interviews", "Answer real questions and get instant feedback."],
  ["rocket-takeoff", "Close the gaps", "Follow your roadmap and apply to matching roles."]];

function BarRows({ rows }) {
  return rows.map(([name, value]) => (
    <div className="bar-row" key={name}><span>{name}</span><div className="track"><div className="fill" style={{ width: `${value}%` }} /></div><span>{value}</span></div>
  ));
}

function Tile({ className = "", children }) {
  const ref = useSpotlight();
  return <article ref={ref} data-spotlight="" className={`tile ${className}`}>{children}</article>;
}

function Step({ index, icon, title, text }) {
  const ref = useSpotlight();
  return (
    <div className="step" ref={ref} data-spotlight="">
      <div className="step-top"><span className="n">0{index}</span><i className={`bi bi-${icon}`} aria-hidden="true" /></div>
      <h3>{title}</h3><p>{text}</p>
    </div>
  );
}

export default function Landing() {
  const { user, loading, appInfo } = useAuth();
  useEffect(() => {
    document.title = "AI Career Guidance, Resume Analysis & Mock Interviews · CareerAI";
    document.body.classList.add("page-public");
    return () => document.body.classList.remove("page-public");
  }, []);
  if (!loading && user) return <Navigate to={homeFor(user)} replace />;

  return (
    <>
      <div className="bg-grid" aria-hidden="true" />
      <nav className="public-nav" aria-label="Main">
        <div className="container">
          <div className="nav-pill">
            <Brand />
            <div className="nav-links">
              <a href="#features">Features</a>
              <a href="#how">How it works</a>
              <Link to="/login">Log in</Link>
            </div>
            <Link to="/register" className="btn btn-primary btn-sm ms-auto ms-lg-0">Get started <i className="bi bi-arrow-right ms-1" /></Link>
          </div>
        </div>
      </nav>

      <main>
        <header className="hero">
          <div className="container">
            <Flashes />
            <div className="hero-copy text-center">
              <a href="#features" className="hero-badge rise"><span className="dot" />AI career studio for students<i className="bi bi-chevron-right" /></a>
              <h1 className="rise rise-2">Land the role you’ve<br className="d-none d-md-inline" /> been <em>working toward.</em></h1>
              <p className="lead rise rise-3">Your private AI career coach, powered by {appInfo.ai_provider}. Score your resume, rehearse real interviews with instant feedback,
                and follow a roadmap built around your own skills.</p>
              <div className="hero-ctas rise rise-4">
                <Link to="/register" className="btn btn-primary btn-lg">Start for free <i className="bi bi-arrow-right ms-1" /></Link>
                <Link to="/login" className="btn btn-light btn-lg">Log in</Link>
              </div>
              <div className="hero-trust rise rise-4">
                <div><b><CountUp value={8} /></b>AI tools in one place</div>
                <div><b><CountUp value={3} /></b>interview difficulty levels</div>
                <div><b><CountUp value={100} />%</b>private to your account</div>
              </div>
            </div>

            <div className="product rise rise-4" aria-label="Illustration of the CareerAI interface">
              <div className="product-glow" aria-hidden="true" />
              <div className="window">
                <div className="window-bar"><span /><span /><span /><div className="window-url"><i className="bi bi-lock-fill" />careerai / dashboard</div></div>
                <div className="window-body">
                  <aside className="mock-side" aria-hidden="true">
                    <div className="mock-brand"><span className="brand-logo sm"><i className="bi bi-stars" /></span>CareerAI</div>
                    {MOCK_NAV.map(([icon, label], i) => <div key={label} className={`mock-link ${i === 0 ? "on" : ""}`}><i className={`bi bi-${icon}`} />{label}</div>)}
                  </aside>
                  <div className="mock-main">
                    <div className="mock-kpis">
                      {MOCK_KPIS.map(([k, v, c]) => <div key={k} className={`mock-kpi ${c}`}><span>{k}</span><b><CountUp value={v} /></b></div>)}
                    </div>
                    <div className="mock-grid">
                      <div className="mock-card">
                        <div className="small-caps">Resume analysis</div>
                        <div className="d-flex align-items-center gap-4 mt-3">
                          <div className="flex-shrink-0"><ScoreRing score={82} size="sm" /></div>
                          <div className="d-grid gap-2 flex-grow-1 min-w-0"><BarRows rows={[["Content", 84], ["Skills", 78], ["Impact", 66], ["Format", 90]]} /></div>
                        </div>
                      </div>
                      <div className="mock-card">
                        <div className="small-caps">Mock interview · Q2 of 5</div>
                        <div className="q">When would you choose a tuple over a list in Python?</div>
                        <div className="ans">Tuples are immutable and hashable, so I use them for fixed records like coordinates or dictionary keys…</div>
                        <div className="d-flex align-items-center gap-2 mt-3 small text-muted">
                          <span className="badge bg-success flex-shrink-0"><i className="bi bi-check2 me-1" />78 / 100</span>
                          <span className="text-truncate">Clear and relevant — add a performance note.</span>
                        </div>
                      </div>
                      <div className="mock-card wide">
                        <div className="d-flex justify-content-between align-items-center"><div className="small-caps">Interview performance</div><span className="badge bg-primary">+18 pts</span></div>
                        <div className="mock-bars" aria-hidden="true">
                          {[42, 55, 48, 63, 70, 66, 78, 84].map((h, i) => <span key={i} style={{ height: `${h}%` }} />)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="float-chip c1" aria-hidden="true"><i className="bi bi-briefcase" />Data Analyst · <b>86% match</b></div>
              <div className="float-chip c2" aria-hidden="true"><i className="bi bi-lightning-charge" />Add measurable results</div>
            </div>
          </div>
        </header>

        <section className="section" id="features">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">Everything in one place</span>
              <h2>One studio for your <em>whole job search.</em></h2>
              <p>Every result is stored in your private dashboard, so you can watch your resume score, interview performance and skills grow over time.</p>
            </div>
            <div className="bento">
              <Tile className="span-2">
                <div className="tile-icon"><i className="bi bi-file-earmark-text" /></div>
                <h3>Resume Analyzer</h3>
                <p>Upload a PDF or DOCX for a score out of 100, strengths, gaps and concrete improvements.</p>
                <div className="tile-visual bars" aria-hidden="true"><BarRows rows={[["Content", 84], ["Skills", 78], ["Impact", 66], ["Formatting", 90]]} /></div>
              </Tile>
              <Tile>
                <div className="tile-icon b"><i className="bi bi-chat-square-text" /></div>
                <h3>Mock Interviews</h3>
                <p>Role-specific questions at three difficulty levels, scored answer by answer, with a final report.</p>
                <div className="tile-visual levels" aria-hidden="true"><span>Easy</span><span className="on">Medium</span><span>Hard</span></div>
              </Tile>
              <Tile>
                <div className="tile-icon g"><i className="bi bi-file-earmark-richtext" /></div>
                <h3>Resume Builder</h3>
                <p>Five templates, a live preview and an AI writing assistant that never invents experience.</p>
              </Tile>
              <Tile>
                <div className="tile-icon a"><i className="bi bi-compass" /></div>
                <h3>Career Guidance</h3>
                <p>Career paths matched to your education, skills and interests — each with clear reasons.</p>
              </Tile>
              <Tile>
                <div className="tile-icon"><i className="bi bi-briefcase" /></div>
                <h3>Job Matching</h3>
                <p>A transparent skill-based match for every listing, and the exact skills you are missing.</p>
              </Tile>
              <Tile className="span-3 tile-row">
                <div>
                  <div className="tile-icon b"><i className="bi bi-signpost-split" /></div>
                  <h3>Learning Roadmaps</h3>
                  <p>Beginner to advanced plans with time estimates, verified resources and progress tracking.</p>
                </div>
                <div className="roadmap-visual" aria-hidden="true">
                  {[["Beginner", 100], ["Intermediate", 60], ["Advanced", 15]].map(([stage, pct]) => (
                    <div className="rv-stage" key={stage}><div className="d-flex justify-content-between small"><span>{stage}</span><span className="text-muted">{pct}%</span></div>
                      <div className="progress mt-2"><div className="progress-bar" style={{ width: `${pct}%` }} /></div></div>
                  ))}
                </div>
              </Tile>
            </div>
          </div>
        </section>

        <section className="section" id="how">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">How it works</span>
              <h2>From profile to <em>offer&#8209;ready</em> in four steps.</h2>
              <p>CareerAI combines AI with your real profile data — no generic advice, and no invented results.</p>
            </div>
            <div className="steps">
              {STEPS.map(([icon, title, text], i) => <Step key={title} index={i + 1} icon={icon} title={title} text={text} />)}
            </div>
          </div>
        </section>

        <section className="pb-5">
          <div className="container">
            <div className="cta-band">
              <div>
                <h2>Your next role starts with <em>one honest assessment.</em></h2>
                <p>Free to use. Your data stays private to your account.</p>
              </div>
              <Link to="/register" className="btn btn-ivory btn-lg">Create free account <i className="bi bi-arrow-right ms-1" /></Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container d-flex flex-wrap justify-content-between align-items-center gap-3">
          <Brand small />
          <span>© CareerAI — Web Technologies semester project</span>
          <span>AI feedback is guidance, not a guarantee of employment outcomes.</span>
        </div>
      </footer>
    </>
  );
}
