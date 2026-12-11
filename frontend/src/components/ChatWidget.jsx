/**
 * CareerAI Assistant: a floating AI chat in the bottom-right corner of every student page.
 * The conversation is kept in this browser tab (sessionStorage) and sent with each question, so the
 * server stores nothing. Answers come from POST /api/assistant/chat; the AI key never reaches the browser.
 */
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const MAX_CHARS = 1000;
const KEEP_MESSAGES = 40;
const STARTERS = [
  "Which career fits my profile?",
  "How can I improve my resume?",
  "Help me prepare for an interview",
  "What should I learn next?",
];
export const ASSISTANT_STORAGE_PREFIX = "careerai.assistant.";

/** Plain-text reply → paragraphs and bullet lists (React escapes everything; no HTML is ever injected). */
function ReplyText({ text }) {
  const blocks = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-•*]\s+/.test(line);
    const last = blocks[blocks.length - 1];
    if (bullet) {
      const item = line.replace(/^[-•*]\s+/, "");
      if (last && last.type === "ul") last.items.push(item); else blocks.push({ type: "ul", items: [item] });
    } else {
      blocks.push({ type: "p", text: line });
    }
  }
  return blocks.map((b, i) => (b.type === "ul"
    ? <ul key={i}>{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
    : <p key={i}>{b.text}</p>));
}

const load = (key) => {
  try { return JSON.parse(sessionStorage.getItem(key)) || []; } catch { return []; }
};

export default function ChatWidget() {
  const { user, appInfo } = useAuth();
  const { pathname } = useLocation();
  const storageKey = `${ASSISTANT_STORAGE_PREFIX}${user.id}`;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(() => load(storageKey));
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(null);          // {text, error, retryable}: the question that could not be answered
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);
  const nextId = useRef(Date.now());

  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-KEEP_MESSAGES))); } catch { /* storage full or disabled */ }
  }, [messages, storageKey]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, pending, failed, open]);

  useEffect(() => { if (open) setTimeout(() => inputRef.current && inputRef.current.focus(), 50); }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    setTimeout(() => launcherRef.current && launcherRef.current.focus(), 0);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // A mock interview is practice: keep the assistant out of the way there
  if (/^\/interview\/\d+\/chat/.test(pathname)) return null;

  const ask = async (text, { retry = false } = {}) => {
    const question = text.trim();
    if (!question || pending) return;
    // on a retry the question is already the last message, so it is not sent twice
    const earlier = retry && messages.length && messages[messages.length - 1].role === "user" ? messages.slice(0, -1) : messages;
    const history = earlier.map((m) => ({ role: m.role, text: m.text }));
    if (!retry) setMessages((list) => [...list, { id: nextId.current++, role: "user", text: question }]);
    setInput("");
    setFailed(null);
    setPending(true);
    try {
      const res = await api.post("/assistant/chat", { message: question, history: history.slice(-10) });
      setMessages((list) => [...list, { id: nextId.current++, role: "assistant", text: res.reply, links: res.links, suggestions: res.suggestions }]);
    } catch (err) {
      setFailed({ text: question, error: err.message, retryable: err.retryable });
    } finally {
      setPending(false);
      setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
    }
  };

  const onSubmit = (e) => { e.preventDefault(); ask(input); };
  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(input); }
  };
  const reset = () => { setMessages([]); setFailed(null); setInput(""); };
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const onLinkClick = () => { if (window.matchMedia("(max-width: 575.98px)").matches) setOpen(false); };

  return (
    <>
      {open && (
        <section className="assistant-panel" role="dialog" aria-modal="false" aria-labelledby="assistantTitle">
          <header className="assistant-head">
            <span className="assistant-avatar" aria-hidden="true"><i className="bi bi-stars" /></span>
            <div className="me-auto min-w-0">
              <h2 id="assistantTitle" className="assistant-title">CareerAI Assistant</h2>
              <div className="assistant-sub">Career help powered by {appInfo.ai_provider}</div>
            </div>
            {messages.length > 0 && (
              <button type="button" className="assistant-icon-btn" onClick={reset} title="New conversation" aria-label="Start a new conversation">
                <i className="bi bi-arrow-counterclockwise" /></button>
            )}
            <button type="button" className="assistant-icon-btn" onClick={close} title="Close" aria-label="Close assistant"><i className="bi bi-x-lg" /></button>
          </header>

          <div className="assistant-body" ref={listRef} role="log" aria-live="polite" aria-label="Conversation with the CareerAI Assistant" tabIndex={0}>
            <div className="assistant-msg bot">
              <p>Hi {user.first_name}! I'm your CareerAI career coach. Ask me about careers, skills, your resume,
                interviews or job hunting. I can see your profile and recent scores, so my advice is personal.</p>
            </div>
            {!messages.length && (
              <div className="assistant-chips">
                {STARTERS.map((s) => <button key={s} type="button" className="assistant-chip" onClick={() => ask(s)}>{s}</button>)}
              </div>
            )}
            {messages.map((m) => (
              <Fragment key={m.id}>
                <div className={`assistant-msg ${m.role === "user" ? "me" : "bot"}`}>
                  {m.role === "user" ? <p>{m.text}</p> : <ReplyText text={m.text} />}
                  {m.links && m.links.length > 0 && (
                    <div className="assistant-links">
                      {m.links.map((l) => (
                        <Link key={l.path} to={l.path} className="assistant-link" onClick={onLinkClick}>
                          <i className="bi bi-arrow-up-right-circle me-1" />{l.label}</Link>
                      ))}
                    </div>
                  )}
                </div>
                {m === lastAssistant && !pending && !failed && m.suggestions && m.suggestions.length > 0 && (
                  <div className="assistant-chips">
                    {m.suggestions.map((s) => <button key={s} type="button" className="assistant-chip" onClick={() => ask(s)}>{s}</button>)}
                  </div>
                )}
              </Fragment>
            ))}
            {pending && (
              <div className="assistant-msg bot" aria-label="The assistant is typing">
                <span className="typing"><span /><span /><span /></span>
              </div>
            )}
            {failed && (
              <div className="assistant-error" role="alert">
                <i className="bi bi-exclamation-triangle me-1" />{failed.error}
                {failed.retryable !== false && (
                  <button type="button" className="btn btn-link btn-sm p-0 ms-1 align-baseline" onClick={() => ask(failed.text, { retry: true })}>Try again</button>
                )}
              </div>
            )}
          </div>

          <form className="assistant-input" onSubmit={onSubmit}>
            <textarea ref={inputRef} rows={1} maxLength={MAX_CHARS} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown}
                      placeholder="Ask about careers, skills, interviews…" aria-label="Message to the CareerAI Assistant" />
            <button type="submit" className="assistant-send" disabled={pending || !input.trim()} aria-label="Send message"><i className="bi bi-send-fill" /></button>
          </form>
          <div className="assistant-foot">AI advice can be imperfect, so double-check important decisions.</div>
        </section>
      )}

      <button type="button" ref={launcherRef} className={`assistant-launcher ${open ? "is-open" : ""}`}
              onClick={() => (open ? close() : setOpen(true))} aria-expanded={open}
              aria-label={open ? "Close CareerAI Assistant" : "Open CareerAI Assistant"} title={open ? "Close" : "Ask the CareerAI Assistant"}>
        <i className={`bi ${open ? "bi-x-lg" : "bi-chat-dots-fill"}`} />
      </button>
    </>
  );
}
