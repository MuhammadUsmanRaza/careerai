/* CareerAI — shared front-end helpers */
(function () {
  "use strict";

  // CSRF token for fetch() requests (the server reads the X-CSRFToken header)
  const meta = document.querySelector('meta[name="csrf-token"]');
  window.CareerAI = {
    csrfToken: meta ? meta.content : "",

    async postJSON(url, data) {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "X-CSRFToken": this.csrfToken,
        },
        credentials: "same-origin",
        body: JSON.stringify(data || {}),
      });
      let body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      if (!res.ok || !body || body.ok === false) {
        const err = new Error((body && body.error) || "The request failed (" + res.status + "). Please try again.");
        err.retryable = body ? body.retryable !== false : true;
        err.status = res.status;
        err.body = body;
        throw err;
      }
      return body;
    },

    escape(text) {
      const div = document.createElement("div");
      div.textContent = text == null ? "" : String(text);
      return div.innerHTML;
    },

    showLoading(message) {
      const overlay = document.getElementById("loadingOverlay");
      if (!overlay) return;
      const msg = overlay.querySelector("[data-loading-text]");
      if (msg && message) msg.textContent = message;
      overlay.classList.add("show");
    },
  };

  // Returning with the Back button restores the page from cache: hide a stale overlay and re-enable buttons
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    const overlay = document.getElementById("loadingOverlay");
    if (overlay) overlay.classList.remove("show");
    document.querySelectorAll("form[data-loading] button, form[data-loading] input[type=submit]")
      .forEach(function (btn) { btn.disabled = false; });
  });

  document.addEventListener("DOMContentLoaded", function () {
    // Server times are UTC: show them in the viewer's own time zone (UTC text stays as the tooltip/fallback)
    document.querySelectorAll("time[data-utc]").forEach(function (el) {
      const d = new Date(el.getAttribute("datetime"));
      if (isNaN(d)) return;
      el.title = el.textContent;
      el.textContent = d.toLocaleString([], { day: "2-digit", month: "short", year: "numeric",
                                              hour: "2-digit", minute: "2-digit" });
    });

    // "Go back" buttons (javascript: URLs are blocked by the Content-Security-Policy)
    document.querySelectorAll("[data-history-back]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (window.history.length > 1) window.history.back(); else window.location.href = "/";
      });
    });

    // Mobile sidebar toggle
    document.querySelectorAll("[data-sidebar-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () { document.body.classList.toggle("sidebar-open"); });
    });
    const backdrop = document.querySelector(".sidebar-backdrop");
    if (backdrop) backdrop.addEventListener("click", function () { document.body.classList.remove("sidebar-open"); });

    // Confirmation for destructive actions (registered first so a cancel stops the loading overlay below)
    document.querySelectorAll("form[data-confirm]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        if (!window.confirm(form.getAttribute("data-confirm"))) e.preventDefault();
      });
    });

    // Forms that call the AI show a loading overlay and disable their submit buttons (no double submits)
    document.querySelectorAll("form[data-loading]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        if (e.defaultPrevented) return;
        if (form.checkValidity && !form.checkValidity()) return;
        form.querySelectorAll('button:not([type="button"]), input[type="submit"]').forEach(function (btn) {
          btn.disabled = true;
        });
        window.CareerAI.showLoading(form.getAttribute("data-loading"));
      });
    });

    // Drag & drop resume upload
    const dz = document.querySelector(".dropzone");
    if (dz) {
      const input = dz.querySelector("input[type=file]");
      const label = dz.querySelector("[data-file-label]");
      const update = function () {
        if (input.files && input.files[0]) {
          const f = input.files[0];
          label.textContent = f.name + " (" + Math.round(f.size / 1024) + " KB)";
          if (f.size > 5 * 1024 * 1024) label.textContent += " — too large (max 5 MB)";
        }
      };
      ["dragenter", "dragover"].forEach(function (ev) {
        dz.addEventListener(ev, function () { dz.classList.add("dragover"); });
      });
      ["dragleave", "drop"].forEach(function (ev) {
        dz.addEventListener(ev, function () { dz.classList.remove("dragover"); });
      });
      input.addEventListener("change", update);
    }

    // Auto-dismiss success flashes
    document.querySelectorAll(".alert-success[data-autohide]").forEach(function (el) {
      setTimeout(function () {
        if (window.bootstrap) bootstrap.Alert.getOrCreateInstance(el).close();
      }, 5000);
    });

    // Tables that scroll sideways (narrow screens) must be reachable and scrollable with the keyboard
    document.querySelectorAll(".table-responsive").forEach(function (box) {
      box.setAttribute("tabindex", "0");
      box.setAttribute("role", "region");
      const head = box.closest(".card") && box.closest(".card").querySelector(".card-header");
      box.setAttribute("aria-label", head ? head.textContent.trim() + " (table)" : "Table");
    });

    // Fill an input from a suggestion chip  <button data-fill="#id" data-value="...">
    document.querySelectorAll("[data-fill]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const target = document.querySelector(btn.getAttribute("data-fill"));
        if (target) { target.value = btn.getAttribute("data-value"); target.focus(); }
      });
    });
  });
})();
