import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import Brand from "./Brand";

const ADMIN_NAV = [
  ["Administration"],
  ["/admin", "speedometer2", "Overview", { end: true }],
  ["/admin/users", "people", "Students"],
  ["/admin/activity", "activity", "Activity"],
  ["/admin/jobs", "briefcase", "Job Listings"],
  ["/admin/skills", "tags", "Skills & Categories"],
];

const STUDENT_NAV = [
  ["Overview"],
  ["/dashboard", "grid-1x2", "Dashboard"],
  ["/profile", "person-circle", "My Profile"],
  ["AI Tools"],
  ["/builder", "file-earmark-richtext", "Resume Builder"],
  ["/resume", "file-earmark-text", "Resume Analyzer"],
  ["/interview", "chat-square-dots", "Mock Interview"],
  ["/career", "compass", "Career Guidance", { end: true }],
  ["Growth"],
  ["/jobs", "briefcase", "Job Matches", { isActive: (p) => p === "/jobs" || /^\/jobs\/\d+/.test(p) }],
  ["/jobs/skill-gap", "bar-chart-steps", "Skill Gap Analyzer"],
  ["/career/roadmaps", "signpost-split", "Learning Roadmap"],
];

export default function Sidebar({ onNavigate }) {
  const { user, logout } = useAuth();
  const { notify } = useUi();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const items = user.is_admin ? ADMIN_NAV : STUDENT_NAV;

  const onLogout = async () => {
    try {
      const res = await logout();
      notify(res.message, "info");
    } catch (e) {
      notify(e.message, "danger");
      navigate("/login");
    }
  };

  return (
    <>
      <aside className="sidebar" aria-label="Main navigation">
        <Brand />
        <nav>
          {items.map(([to, icon, label, opts = {}]) => {
            if (!icon) return <div key={to} className="nav-section">{to}</div>;
            const custom = opts.isActive ? opts.isActive(pathname) : null;
            return (
              <NavLink key={to} to={to} end={opts.end} onClick={onNavigate}
                       className={({ isActive }) => `nav-link ${(custom ?? isActive) ? "active" : ""}`}>
                <i className={`bi bi-${icon}`} /><span>{label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-user">
          <div className="avatar">{user.initials}</div>
          <div className="min-w-0">
            <div className="name text-truncate" style={{ maxWidth: 130 }}>{user.full_name}</div>
            <div className="role">{user.is_admin ? "Administrator" : "Student"}</div>
          </div>
          <button type="button" className="logout-btn ms-auto" title="Log out" aria-label="Log out" onClick={onLogout}>
            <i className="bi bi-box-arrow-right" />
          </button>
        </div>
      </aside>
      <div className="sidebar-backdrop" onClick={onNavigate} aria-hidden="true" />
    </>
  );
}
