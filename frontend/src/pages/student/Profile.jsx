import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../../api/client";
import Field from "../../components/Field";
import { usePageTitle } from "../../components/layout/PageContext";
import { ErrorState, PageLoader } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { useForm } from "../../hooks/useForm";

const PROFICIENCY_CHIP = { advanced: "chip-success", intermediate: "chip-primary" };

function ProfileForm({ profile, educationLevels, onSaved }) {
  const { notify } = useUi();
  const form = useForm(Object.fromEntries(Object.entries(profile).filter(([k]) => !["skills", "completion", "email"].includes(k))
    .map(([k, v]) => [k, v ?? ""])));
  const f = form.field;
  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await form.submit((values) => api.put("/profile", values));
      if (res) { notify(res.message, "success"); onSaved(res.profile); }
    } catch (err) { notify(err.message, "danger"); }
  };
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="row">
        <div className="col-md-6"><Field label="Full name" {...f("full_name")} /></div>
        <div className="col-md-6"><Field label="Headline" placeholder="e.g. CS student & aspiring Python developer" {...f("headline")} /></div>
        <div className="col-md-6"><Field label="Phone" {...f("phone")} /></div>
        <div className="col-md-6"><Field label="Location" placeholder="City, Country" {...f("location")} /></div>
        <div className="col-12"><Field as="textarea" rows={3} label="About me" {...f("bio")} /></div>
      </div>
      <h3 className="small-caps mt-2 mb-3">Education</h3>
      <div className="row">
        <div className="col-md-6"><Field as="select" label="Education level" options={educationLevels} {...f("education_level")} /></div>
        <div className="col-md-6"><Field label="Institution" {...f("institution")} /></div>
        <div className="col-md-6"><Field label="Field of study" placeholder="e.g. Computer Science" {...f("field_of_study")} /></div>
        <div className="col-md-6"><Field label="Graduation year" type="number" placeholder="e.g. 2026" min={1970} max={2040} {...f("graduation_year")} /></div>
      </div>
      <h3 className="small-caps mt-2 mb-3">Career</h3>
      <div className="row">
        <div className="col-12"><Field as="textarea" rows={2} label="Interests" placeholder="e.g. web apps, data visualisation, AI, design" {...f("interests")} /></div>
        <div className="col-12"><Field label="Career goal" placeholder="e.g. Become a backend developer at a product company" {...f("career_goal")} /></div>
        <div className="col-md-6"><Field label="LinkedIn URL" type="url" placeholder="https://linkedin.com/in/…" {...f("linkedin_url")} /></div>
        <div className="col-md-6"><Field label="GitHub URL" type="url" placeholder="https://github.com/…" {...f("github_url")} /></div>
      </div>
      <div className="text-end"><button type="submit" className="btn btn-primary px-4" disabled={form.submitting}>Save profile</button></div>
    </form>
  );
}

function PasswordForm() {
  const { notify } = useUi();
  const form = useForm({ current_password: "", new_password: "", confirm_password: "" });
  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await form.submit((values) => api.post("/profile/password", values));
      if (res) { notify(res.message, "success"); form.setValues({ current_password: "", new_password: "", confirm_password: "" }); }
    } catch (err) { notify(err.message, "danger"); }
  };
  return (
    <form onSubmit={onSubmit} noValidate>
      <Field label="Current password" type="password" autoComplete="current-password" {...form.field("current_password")} />
      <Field label="New password" type="password" autoComplete="new-password" {...form.field("new_password")} />
      <Field label="Confirm new password" type="password" autoComplete="new-password" {...form.field("confirm_password")} />
      <button type="submit" className="btn btn-light w-100" disabled={form.submitting}>Change password</button>
    </form>
  );
}

function SkillsCard({ skills, allSkills, onChange }) {
  const { notify } = useUi();
  const [name, setName] = useState("");
  const [proficiency, setProficiency] = useState("beginner");
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post("/profile/skills", { name, proficiency });
      notify(res.message, "success");
      setName("");
      onChange(res);
    } catch (err) { notify(err.message, "danger"); } finally { setBusy(false); }
  };
  const remove = async (us) => {
    try {
      const res = await api.del(`/profile/skills/${us.id}`);
      notify(res.message, "info");
      onChange(res);
    } catch (err) { notify(err.message, "danger"); }
  };

  const sorted = [...skills].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="card mb-4" id="skills">
      <div className="card-header"><i className="bi bi-tags me-2 text-purple" />My skills <span className="badge bg-light text-dark ms-1">{skills.length}</span></div>
      <div className="card-body">
        <form onSubmit={add} className="mb-3">
          <div className="input-group mb-2">
            <input className="form-control" placeholder="e.g. Python" list="skillOptions" autoComplete="off" aria-label="Skill"
                   value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
            <select className="form-select" style={{ maxWidth: 140 }} aria-label="Skill level" value={proficiency} onChange={(e) => setProficiency(e.target.value)}>
              <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
            </select>
          </div>
          <datalist id="skillOptions">{allSkills.map((s) => <option key={s} value={s} />)}</datalist>
          <button type="submit" className="btn btn-soft btn-sm w-100" disabled={busy || !name.trim()}><i className="bi bi-plus-lg me-1" />Add / update skill</button>
        </form>
        {sorted.length ? sorted.map((us) => (
          <span key={us.id} className={`chip ${PROFICIENCY_CHIP[us.proficiency] || ""}`}>
            {us.name} <span className="opacity-75 fw-normal">· {us.proficiency}</span>
            <button type="button" className="btn-close" aria-label={`Remove ${us.name}`} onClick={() => remove(us)} />
          </span>
        )) : <p className="text-muted small mb-0">No skills yet. Add skills manually or import them from your resume analysis.</p>}
      </div>
    </div>
  );
}

export default function Profile() {
  usePageTitle("My Profile");
  const { user, refresh } = useAuth();
  const { hash } = useLocation();
  const { data, error, loading, setData } = useApi("/profile");

  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [data, hash]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const { profile } = data;

  const onSkills = (res) => {
    setData((d) => ({ ...d, profile: { ...d.profile, skills: res.skills, completion: res.completion } }));
    refresh();
  };

  return (
    <>
      <h1 className="visually-hidden">My profile</h1>
      <div className="row g-4">
        <div className="col-xl-4">
          <div className="card mb-4">
            <div className="card-body text-center p-4">
              <div className="avatar lg mx-auto mb-3">{user.initials}</div>
              <h2 className="h5 mb-0">{user.full_name}</h2>
              <div className="text-muted small mb-3">{profile.headline || profile.email}</div>
              <div className="d-flex justify-content-between small mb-1"><span>Profile completion</span><strong>{profile.completion}%</strong></div>
              <div className="progress mb-2"><div className="progress-bar" style={{ width: `${profile.completion}%` }} /></div>
              <p className="small text-muted mb-0">Complete fields, add 3+ skills and upload a resume to reach 100%.</p>
            </div>
          </div>
          <SkillsCard skills={profile.skills} allSkills={data.all_skills} onChange={onSkills} />
          <div className="card">
            <div className="card-header"><i className="bi bi-shield-lock me-2 text-primary" />Change password</div>
            <div className="card-body"><PasswordForm /></div>
          </div>
        </div>
        <div className="col-xl-8">
          <div className="card">
            <div className="card-header"><i className="bi bi-person-lines-fill me-2 text-primary" />Personal &amp; education details</div>
            <div className="card-body">
              <ProfileForm profile={profile} educationLevels={data.education_levels}
                           onSaved={(p) => { setData((d) => ({ ...d, profile: p })); refresh(); }} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
