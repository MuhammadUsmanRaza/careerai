import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../../components/layout/AuthLayout";
import Field from "../../components/Field";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useForm } from "../../hooks/useForm";

export default function Register() {
  const { register } = useAuth();
  const { notify } = useUi();
  const navigate = useNavigate();
  const form = useForm({ full_name: "", email: "", password: "", confirm_password: "", accept_terms: false });
  useEffect(() => { document.title = "Create account · CareerAI"; }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await form.submit((values) => register(values));
      if (!res) return;
      notify(res.message, "success");
      navigate("/profile", { replace: true });
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  return (
    <AuthLayout>
      <h1 className="mb-2">Create your account.</h1>
      <p className="text-muted mb-4">Start improving your resume and interview skills today.</p>
      <form onSubmit={onSubmit} noValidate>
        <Field label="Full name" placeholder="e.g. Ayesha Khan" autoComplete="name" {...form.field("full_name")} />
        <Field label="Email" type="email" placeholder="you@example.com" autoComplete="email" {...form.field("email")} />
        <div className="row">
          <div className="col-sm-6">
            <Field label="Password" type="password" help="8+ characters, letters and numbers" autoComplete="new-password" {...form.field("password")} />
          </div>
          <div className="col-sm-6">
            <Field label="Confirm password" type="password" autoComplete="new-password" {...form.field("confirm_password")} />
          </div>
        </div>
        <Field as="checkbox" label="I agree to use CareerAI responsibly" {...form.field("accept_terms")} />
        <button type="submit" className="btn btn-primary w-100 py-2" disabled={form.submitting}>
          {form.submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="text-center text-muted mt-4 mb-0">Already registered? <Link to="/login" className="fw-semibold">Log in</Link></p>
    </AuthLayout>
  );
}
