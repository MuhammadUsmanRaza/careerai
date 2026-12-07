/**
 * Bootstrap form field with a label, help text and server-side validation errors.
 *   <Field label="Email" type="email" {...form.field("email")} />
 *   <Field as="select" options={[["", "Any"], ["a", "A"]]} ... />
 *   <Field as="checkbox" label="Remember me" ... />
 */
export default function Field({
  name, label, value, onChange, errors, as = "input", type = "text", options = [], help, placeholder,
  rows, required, maxLength, className = "", id, ...rest
}) {
  const fieldId = id || `f-${name}`;
  const invalid = errors && errors.length ? " is-invalid" : "";
  const feedback = (errors || []).map((e) => <div key={e} className="invalid-feedback d-block">{e}</div>);

  if (as === "checkbox") {
    return (
      <div className="mb-3">
        <div className="form-check">
          <input id={fieldId} name={name} type="checkbox" className={`form-check-input${invalid}`}
                 checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} {...rest} />
          <label className="form-check-label" htmlFor={fieldId}>{label}</label>
        </div>
        {help && <div className="form-text">{help}</div>}
        {feedback}
      </div>
    );
  }

  const common = {
    id: fieldId, name, value: value ?? "", placeholder, required, maxLength,
    onChange: (e) => onChange(e.target.value), "aria-invalid": invalid ? true : undefined, ...rest,
  };
  let control;
  if (as === "textarea") control = <textarea className={`form-control ${className}${invalid}`} rows={rows || 3} {...common} />;
  else if (as === "select") {
    control = (
      <select className={`form-select ${className}${invalid}`} {...common}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    );
  } else control = <input type={type} className={`form-control ${className}${invalid}`} {...common} />;

  return (
    <div className="mb-3">
      {label && <label className="form-label" htmlFor={fieldId}>{label}</label>}
      {control}
      {help && <div className="form-text">{help}</div>}
      {feedback}
    </div>
  );
}
