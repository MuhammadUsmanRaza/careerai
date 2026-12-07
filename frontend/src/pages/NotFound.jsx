import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function NotFound() {
  const navigate = useNavigate();
  useEffect(() => { document.title = "Page not found · CareerAI"; }, []);
  return (
    <main className="min-vh-100 d-flex align-items-center justify-content-center p-3">
      <div className="text-center rise" style={{ maxWidth: 520 }}>
        <div className="error-code mb-2">404</div>
        <h1 className="mb-3 fw-semibold" style={{ fontSize: "2.2rem", letterSpacing: "-.04em" }}>Page not found</h1>
        <p className="text-muted mb-4">The page you are looking for does not exist or was moved.</p>
        <div className="d-flex gap-2 justify-content-center">
          <button type="button" className="btn btn-light" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}>Go back</button>
          <Link to="/" className="btn btn-primary">Home</Link>
        </div>
      </div>
    </main>
  );
}
