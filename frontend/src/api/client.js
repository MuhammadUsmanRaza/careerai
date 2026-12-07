/**
 * CareerAI API client.
 *
 * Every request goes to the Express REST API under /api (same origin: Vite proxies it in
 * development, Express serves the React build in production). The session lives in an httpOnly
 * cookie; state-changing requests carry the CSRF token from /api/auth/me in the X-CSRF-Token header.
 * No AI key or secret ever reaches the browser — all AI calls happen on the server.
 */

let csrfToken = "";

export function setCsrfToken(token) {
  csrfToken = token || "";
}

/** Error thrown for any non-2xx response. `errors` holds per-field validation messages (422). */
export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.error) || `The request failed (${status}). Please try again.`);
    this.status = status;
    this.body = body || {};
    this.errors = (body && body.errors) || null;
    this.retryable = body ? body.retryable !== false : true;
  }
}

function queryString(params) {
  if (!params) return "";
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export async function request(path, { method = "GET", body, params } = {}) {
  const headers = { Accept: "application/json" };
  const init = { method, headers, credentials: "same-origin" };
  if (method !== "GET" && method !== "HEAD") headers["X-CSRF-Token"] = csrfToken;
  if (body instanceof FormData) {
    init.body = body;                       // the browser sets the multipart boundary
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`/api${path}${queryString(params)}`, init);
  } catch {
    throw new ApiError(0, { error: "Cannot reach the CareerAI server. Check your connection and try again." });
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok || !data || data.ok === false) {
    // The session ended (expired, password changed elsewhere, account deactivated)
    if (res.status === 401) window.dispatchEvent(new CustomEvent("careerai:unauthorized"));
    throw new ApiError(res.status, data);
  }
  return data;
}

export const api = {
  get: (path, params) => request(path, { params }),
  post: (path, body = {}) => request(path, { method: "POST", body }),
  put: (path, body = {}) => request(path, { method: "PUT", body }),
  patch: (path, body = {}) => request(path, { method: "PATCH", body }),
  del: (path) => request(path, { method: "DELETE" }),
  upload: (path, formData) => request(path, { method: "POST", body: formData }),
};
