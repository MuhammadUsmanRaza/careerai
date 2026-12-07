import { useEffect } from "react";
import { useUi } from "../context/UiContext";

const ICONS = { success: "bi-check-circle-fill", danger: "bi-exclamation-octagon-fill", warning: "bi-exclamation-triangle-fill" };

function Flash({ message, dismiss }) {
  const { id } = message;
  const cat = ["success", "info", "warning", "danger"].includes(message.category) ? message.category : "info";
  // Success messages close themselves after 5 seconds
  useEffect(() => {
    if (cat !== "success") return undefined;
    const t = setTimeout(() => dismiss(id), 5000);
    return () => clearTimeout(t);
  }, [cat, id, dismiss]);
  return (
    <div className={`alert alert-${cat} alert-dismissible fade show d-flex align-items-start gap-2 shadow-sm`} role="alert">
      <i className={`bi ${ICONS[cat] || "bi-info-circle-fill"} mt-1`} />
      <div className="flex-grow-1">{message.text}</div>
      <button type="button" className="btn-close" aria-label="Close" onClick={() => dismiss(id)} />
    </div>
  );
}

/** Flash messages from useUi().notify(), rendered at the top of the page content. */
export default function Flashes() {
  const { messages, dismiss } = useUi();
  if (!messages.length) return null;
  return <div className="mb-3">{messages.map((m) => <Flash key={m.id} message={m} dismiss={dismiss} />)}</div>;
}
