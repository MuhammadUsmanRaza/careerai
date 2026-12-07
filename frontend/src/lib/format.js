/** Formatting helpers shared by the pages. Server times are UTC ISO strings; we show local time. */

export function scoreClass(score) {
  if (score === null || score === undefined) return "secondary";
  if (score >= 75) return "success";
  if (score >= 50) return "warning";
  return "danger";
}

export const SCORE_COLORS = { success: "#34d399", warning: "#fbbf24", danger: "#fb7185", secondary: "#5b5b70" };

const toDate = (v) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function formatDateTime(v) {
  const d = toDate(v);
  return d ? d.toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
}

export function formatDate(v) {
  const d = toDate(v);
  return d ? d.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" }) : "—";
}

export function fileSize(n) {
  const b = n || 0;
  return b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export function truncate(text, length = 140) {
  const s = String(text ?? "");
  if (s.length <= length + 5) return s;
  const cut = s.slice(0, length - 3);
  const i = cut.lastIndexOf(" ");
  return `${i > 0 ? cut.slice(0, i) : cut}...`;
}

export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Build a client-side URL with query parameters (empty values are left out). */
export function withQuery(path, params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== "") q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
