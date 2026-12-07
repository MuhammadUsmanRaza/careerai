import { useState } from "react";
import { api } from "../../api/client";
import Field from "../../components/Field";
import { usePageTitle } from "../../components/layout/PageContext";
import { EmptyState, ErrorState, PageHeader, PageLoader } from "../../components/ui";
import { useUi } from "../../context/UiContext";
import { useApi } from "../../hooks/useApi";
import { useForm } from "../../hooks/useForm";

function SkillRow({ skill, usage, onMove, onDelete }) {
  const [category, setCategory] = useState("");
  return (
    <tr>
      <td className="fw-semibold">{skill.name}</td>
      <td className="small text-muted d-none d-sm-table-cell">{usage} job(s)</td>
      <td className="text-end">
        <form className="d-inline-flex gap-1" onSubmit={async (e) => { e.preventDefault(); if (await onMove(skill, category)) setCategory(""); }}>
          <input type="text" className="form-control form-control-sm" style={{ maxWidth: 140 }} list="categoryList" placeholder="Move to…"
                 aria-label={`New category for ${skill.name}`} required value={category} onChange={(e) => setCategory(e.target.value)} />
          <button className="btn btn-sm btn-soft">Move</button>
        </form>{" "}
        <button type="button" className="btn btn-sm btn-light text-danger" aria-label={`Delete ${skill.name}`} onClick={() => onDelete(skill)}><i className="bi bi-trash" /></button>
      </td>
    </tr>
  );
}

export default function Skills() {
  usePageTitle("Skills & Categories");
  const { notify } = useUi();
  const { data, error, loading, reload } = useApi("/admin/skills");
  const addForm = useForm({ name: "", category: "" });
  const renameForm = useForm({ old_category: "", new_category: "" });

  if (loading) return <PageLoader />;
  if (error) return <ErrorState error={error} />;
  const categories = data.categories;

  const run = async (form, fn, reset) => {
    try {
      const res = await form.submit(fn);
      if (!res) return;
      notify(res.message, "success");
      form.setValues(reset);
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };
  const move = async (skill, category) => {
    try {
      notify((await api.patch(`/admin/skills/${skill.id}`, { category })).message, "success");
      reload();
      return true;
    } catch (err) { notify(err.message, "danger"); return false; }
  };
  const remove = async (skill) => {
    if (!window.confirm(`Delete “${skill.name}”? It will be removed from all jobs and student profiles.`)) return;
    try {
      notify((await api.del(`/admin/skills/${skill.id}`)).message, "info");
      reload();
    } catch (err) { notify(err.message, "danger"); }
  };

  return (
    <>
      <PageHeader title="Skills catalogue" subtitle={`${data.total} skills in ${categories.length} categories.`} />
      <datalist id="categoryList">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="row g-4">
        <div className="col-lg-4">
          <div className="card mb-4"><div className="card-header">Add skill</div><div className="card-body">
            <form noValidate onSubmit={(e) => { e.preventDefault(); run(addForm, (v) => api.post("/admin/skills", v), { name: "", category: "" }); }}>
              <Field label="Skill name" maxLength={80} {...addForm.field("name")} />
              <Field label="Category" maxLength={60} list="categoryList" autoComplete="off" help="Pick an existing category or type a new one." {...addForm.field("category")} />
              <button className="btn btn-primary w-100" disabled={addForm.submitting}>Add skill</button>
            </form>
          </div></div>
          <div className="card"><div className="card-header">Rename / merge category</div><div className="card-body">
            <form noValidate onSubmit={(e) => { e.preventDefault(); run(renameForm, (v) => api.post("/admin/skills/rename-category", v), { old_category: "", new_category: "" }); }}>
              <Field as="select" label="Category" options={[["", "Choose a category…"], ...categories.map((c) => [c, c])]} {...renameForm.field("old_category")} />
              <Field label="New name" maxLength={60} help="Using an existing name merges the two categories." {...renameForm.field("new_category")} />
              <button className="btn btn-light w-100" disabled={renameForm.submitting}>Rename category</button>
            </form>
          </div></div>
        </div>
        <div className="col-lg-8">
          {categories.length ? categories.map((category) => (
            <div className="card mb-3" key={category}>
              <div className="card-header d-flex justify-content-between"><span>{category}</span><span className="badge bg-light text-dark">{data.grouped[category].length}</span></div>
              <div className="table-responsive"><table className="table table-sm"><tbody>
                {data.grouped[category].map((s) => (
                  <SkillRow key={s.id} skill={s} usage={data.usage[s.id] || 0} onMove={move} onDelete={remove} />
                ))}
              </tbody></table></div>
            </div>
          )) : <div className="card"><EmptyState icon="tags">No skills yet. Run <code>npm run seed-db</code> or add one.</EmptyState></div>}
        </div>
      </div>
    </>
  );
}
