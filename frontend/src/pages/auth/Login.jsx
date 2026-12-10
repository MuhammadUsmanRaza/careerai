import { useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AuthLayout from "../../components/layout/AuthLayout";
import Field from "../../components/Field";
import { homeFor, useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useForm } from "../../hooks/useForm";

/** Only follow ?next= to a path on this site (prevents open redirects). */
function safeNext(target) {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.includes("\\")) return null;
  if ([...target].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;  // control characters
  return target;
}

export default function Login() {
  const { login } = useAuth();
  const { notify } = useUi();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const form = useForm({ email: "", password: "", remember: false });
  useEffect(() => { document.title = "Log in · CareerAI"; }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await form.submit((values) => login(values));
      if (!res) return;
      notify(res.message, "success");
      navigate(safeNext(params.get("next")) || homeFor(res.user), { replace: true });
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  return (
    <AuthLayout>
      <h1 className="mb-2">Welcome back.</h1>
      <p className="text-muted mb-4">Log in to continue your career journey.</p>
      <form onSubmit={onSubmit} noValidate>
        <Field label="Email" type="email" placeholder="you@example.com" autoComplete="email" {...form.field("email")} />
        <Field label="Password" type="password" placeholder="Your password" autoComplete="current-password" {...form.field("password")} />
        <Field as="checkbox" label="Remember me" {...form.field("remember")} />
        <button type="submit" className="btn btn-primary w-100 py-2" disabled={form.submitting}>
          {form.submitting ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="text-center text-muted mt-4 mb-0">New to CareerAI? <Link to="/register" className="fw-semibold">Create an account</Link></p>
    </AuthLayout>
  );
}
