import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import Field from "../../components/Field";
import { usePageTitle } from "../../components/layout/PageContext";
import { ErrorState, PageHeader, PageLoader } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { useForm } from "../../hooks/useForm";

const EMPTY = {
  title: "", company: "", location: "", job_type: "Full-time", experience_level: "Entry", salary_range: "",
  description: "", apply_url: "", required_skills: "", preferred_skills: "", is_sample: true, is_active: true,
};
const FIELDS = Object.keys(EMPTY);

/** Create (/admin/jobs/new) or edit (/admin/jobs/:id/edit) a job listing. */
export default function JobForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { notify } = useUi();
  // a new job only needs the option lists, which the listing endpoint also returns
  const { data, error, loading } = useApi(editing ? `/admin/jobs/${id}` : "/admin/jobs");
  const form = useForm(EMPTY);
  const { setValues } = form;
  usePageTitle(editing ? "Edit job" : "New job", editing ? "Edit Job Listing" : "New Job Listing");

  useEffect(() => {
    if (editing && data && data.job) {
      setValues(Object.fromEntries(FIELDS.map((k) => [k, data.job[k] ?? EMPTY[k]])));
    }
  }, [editing, data, setValues]);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const opts = (list) => list.map((v) => [v, v]);

  const onSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await form.submit((v) => (editing ? api.put(`/admin/jobs/${id}`, v) : api.post("/admin/jobs", v)));
      if (!res) return;
      notify(res.message, "success");
      navigate("/admin/jobs");
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title={editing ? data.job.title : "Create a job listing"} subtitle="Skills are used by the matching algorithm (required = 2 pts, preferred = 1 pt).">
        <Link to="/admin/jobs" className="btn btn-light"><i className="bi bi-arrow-left me-1" />Back</Link>
      </PageHeader>
      <div className="card"><div className="card-body p-4">
        <form onSubmit={onSubmit} noValidate>
          <div className="row">
            <div className="col-md-6"><Field label="Job title" maxLength={150} {...form.field("title")} /></div>
            <div className="col-md-6"><Field label="Company" maxLength={150} {...form.field("company")} /></div>
            <div className="col-md-4"><Field label="Location" maxLength={120} {...form.field("location")} /></div>
            <div className="col-md-4"><Field as="select" label="Job type" options={opts(data.job_types)} {...form.field("job_type")} /></div>
            <div className="col-md-4"><Field as="select" label="Experience level" options={opts(data.levels)} {...form.field("experience_level")} /></div>
            <div className="col-md-6"><Field label="Salary range" maxLength={80} {...form.field("salary_range")} /></div>
            <div className="col-md-6"><Field label="Application URL" type="url" maxLength={500} help="Must be a genuine URL (company page or job board)." {...form.field("apply_url")} /></div>
            <div className="col-12"><Field as="textarea" label="Description" rows={5} maxLength={5000} {...form.field("description")} /></div>
            <div className="col-md-6"><Field label="Required skills (comma separated)" placeholder="Python, SQL, Git" maxLength={600} {...form.field("required_skills")} /></div>
            <div className="col-md-6"><Field label="Preferred skills (comma separated)" placeholder="Docker, AWS" maxLength={600} {...form.field("preferred_skills")} /></div>
            <div className="col-md-6"><Field as="checkbox" label="Sample / demonstration listing" help="Tick for fictional demo listings; students see a “Sample” badge." {...form.field("is_sample")} /></div>
            <div className="col-md-6"><Field as="checkbox" label="Active (visible to students)" {...form.field("is_active")} /></div>
          </div>
          <div className="text-end"><button type="submit" className="btn btn-primary px-4" disabled={form.submitting}>Save job</button></div>
        </form>
      </div></div>
    </>
  );
}
