import { Navigate, Outlet, useLocation } from "react-router-dom";
import { homeFor, useAuth } from "../context/AuthContext";
import { ErrorState, PageLoader } from "./ui";

/**
 * Route guard. role = "student" | "admin". Visitors are sent to /login (and back afterwards);
 * a student opening an admin page (or the reverse) gets a 403 page, like the API itself.
 * The API enforces the same rules on every request — this only improves the experience.
 */
export default function RequireAuth({ role, children }) {
  const { user, loading, loggedOut } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!user) {
    if (loggedOut) return <Navigate to="/login" replace />;
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if ((role === "admin" && !user.is_admin) || (role === "student" && user.is_admin)) {
    return (
      <div className="container py-5">
        <ErrorState error={{ status: 403, message: "You do not have permission to view this page." }} />
      </div>
    );
  }
  return children || <Outlet />;
}

/** Login/registration pages: already signed-in users go straight to their dashboard. */
export function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return children;
}
