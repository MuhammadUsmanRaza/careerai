import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Lets a page set the browser title, the top-bar breadcrumb and top-bar buttons. */
export const PageContext = createContext({ setCrumb: () => {}, actionsEl: null });

export function usePageMeta() {
  const [crumb, setCrumb] = useState("");
  const [actionsEl, setActionsEl] = useState(null);
  return { crumb, setCrumb, actionsEl, setActionsEl };
}

/** usePageTitle("Resume Analysis") → "Resume Analysis · CareerAI" and the top-bar breadcrumb. */
export function usePageTitle(title, crumb) {
  const { setCrumb } = useContext(PageContext);
  useEffect(() => {
    document.title = title ? `${title} · CareerAI` : "CareerAI";
    setCrumb(crumb || title || "");
  }, [title, crumb, setCrumb]);
}

/** Buttons rendered on the right of the top bar. */
export function TopbarActions({ children }) {
  const { actionsEl } = useContext(PageContext);
  return actionsEl ? createPortal(children, actionsEl) : null;
}
