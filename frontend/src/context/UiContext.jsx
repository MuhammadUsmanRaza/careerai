import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

const UiContext = createContext(null);

/**
 * App-wide UI state:
 *  - notify(): flash messages (shown on the current page and, after a navigation, on the next one)
 *  - withLoading(): the full-screen "AI is working" overlay while an AI request runs
 */
export function UiProvider({ children }) {
  const [messages, setMessages] = useState([]);
  const [loadingText, setLoadingText] = useState(null);
  const nextId = useRef(1);
  const location = useLocation();

  const notify = useCallback((text, category = "info") => {
    if (!text) return;
    setMessages((list) => [...list, { id: nextId.current++, text, category, at: Date.now() }]);
  }, []);

  const dismiss = useCallback((id) => setMessages((list) => list.filter((m) => m.id !== id)), []);

  // Like server-side flash messages: a message created just before a navigation (for example
  // "Resume deleted." followed by a redirect) is shown on the next page; older ones are cleared.
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) { firstPath.current = false; return; }
    const now = Date.now();
    setMessages((list) => list.filter((m) => now - m.at < 1500).map((m) => ({ ...m, at: 0 })));
  }, [location.pathname]);

  const withLoading = useCallback(async (text, fn) => {
    setLoadingText(text || "The AI is analysing your data. This can take up to a minute.");
    try {
      return await fn();
    } finally {
      setLoadingText(null);
    }
  }, []);

  const value = useMemo(() => ({ messages, notify, dismiss, withLoading }), [messages, notify, dismiss, withLoading]);

  return (
    <UiContext.Provider value={value}>
      {children}
      <div className={`loading-overlay ${loadingText ? "show" : ""}`} role="status" aria-live="polite">
        {loadingText && (
          <div className="loading-card">
            <div className="spinner-border mb-3" style={{ width: "2.6rem", height: "2.6rem" }} />
            <p className="loading-title mb-1">Working on it…</p>
            <p className="text-muted mb-0 small">{loadingText}</p>
            <div className="loading-bar" aria-hidden="true"><span /></div>
          </div>
        )}
      </div>
    </UiContext.Provider>
  );
}

export function useUi() {
  return useContext(UiContext);
}
