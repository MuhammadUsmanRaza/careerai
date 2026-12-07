import { useCallback, useState } from "react";
import { ApiError } from "../api/client";

/**
 * Controlled form state with server-side validation errors.
 *
 *   const form = useForm({ email: "", password: "" });
 *   <Field {...form.field("email")} label="Email" />
 *   form.submit(async (values) => api.post("/auth/login", values))
 *
 * The API validates every field; a 422 response's {errors: {field: [..]}} is shown under the inputs.
 */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const setValue = useCallback((name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }, []);

  const field = (name) => ({
    name,
    value: values[name] ?? "",
    errors: errors[name],
    onChange: (value) => setValue(name, value),
  });

  /** Run `fn(values)`; validation errors are kept, other errors are re-thrown to the caller. */
  const submit = async (fn) => {
    setSubmitting(true);
    setErrors({});
    try {
      return await fn(values);
    } catch (err) {
      if (err instanceof ApiError && err.errors && !Array.isArray(err.errors)) {
        setErrors(err.errors);
        return null;
      }
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  return { values, setValues, setValue, errors, setErrors, field, submit, submitting };
}
