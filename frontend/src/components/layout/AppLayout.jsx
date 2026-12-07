import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import Flashes from "../Flashes";
import Sidebar from "./Sidebar";
import { PageContext, usePageMeta } from "./PageContext";

/** Signed-in shell: sidebar navigation, top bar with breadcrumb, flash messages and the page. */
export default function AppLayout() {
  const { user } = useAuth();
  const meta = usePageMeta();
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);

  const closeSidebar = () => document.body.classList.remove("sidebar-open");
  useEffect(() => { closeSidebar(); window.scrollTo(0, 0); }, [pathname]);

  // Glass top bar once the page scrolls
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <PageContext.Provider value={meta}>
      <div className="app-shell">
        <Sidebar onNavigate={closeSidebar} />
        <div className="main">
          <header className={`topbar ${scrolled ? "scrolled" : ""}`}>
            <button className="menu-toggle" aria-label="Open menu" onClick={() => document.body.classList.toggle("sidebar-open")}>
              <i className="bi bi-list fs-4" />
            </button>
            <div className="page-title">
              <span className="crumb-root">{user.is_admin ? "Admin" : "Workspace"}</span>
              <i className="bi bi-chevron-right crumb-sep" aria-hidden="true" />
              <span className="crumb-current">{meta.crumb}</span>
            </div>
            <div className="ms-auto d-flex align-items-center gap-2" ref={meta.setActionsEl} />
          </header>
          <main className="content">
            <Flashes />
            <Outlet />
          </main>
        </div>
      </div>
    </PageContext.Provider>
  );
}
