/* CareerAI — Resume Builder editor.
 * Holds the resume as one JS object (same shape the server validates), keeps the
 * form and live preview in sync, autosaves to the server and calls the AI assistant.
 * All AI requests go to the server; the AI key never reaches the browser. */
(function () {
  "use strict";
  const cfg = JSON.parse(document.getElementById("builderData").textContent);
  const state = cfg.resume;
  const esc = (t) => window.CareerAI.escape(t);
  const BLANK = {
    education: { degree: "", institution: "", field: "", start: "", end: "", current: false, grade: "" },
    experience: { job_title: "", company: "", location: "", start: "", end: "", current: false, responsibilities: "", achievements: "" },
    skills: { name: "", category: "technical", level: "" },
    projects: { title: "", description: "", technologies: "", url: "" },
    certifications: { name: "", issuer: "", issue_date: "", url: "" },
  };
  const LIST_TITLES = { education: "Education", experience: "Experience", skills: "Skill", projects: "Project", certifications: "Certification" };

  // ------------------------------------------------------------------ helpers
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtMonth(v) {
    const m = /^(\d{4})-(\d{2})$/.exec(v || "");
    return m ? MONTHS[parseInt(m[2], 10) - 1] + " " + m[1] : (v || "");
  }
  function dateRange(e) {
    const s = fmtMonth(e.start), end = e.current ? "Present" : fmtMonth(e.end);
    return s && end ? s + " – " + end : (s || end);
  }
  function lines(text) {
    return (text || "").split("\n").map((l) => l.trim().replace(/^[-•*·]\s*/, "")).filter(Boolean);
  }
  function getPath(path) { return path.split(".").reduce((o, k) => (o ? o[k] : ""), state); }
  function setPath(path, value) {
    const keys = path.split("."); let o = state;
    keys.slice(0, -1).forEach((k) => { o = o[k]; });
    o[keys[keys.length - 1]] = value;
  }

  // ------------------------------------------------------------------ preview
  function renderPreview() {
    const p = state.personal;
    const el = document.getElementById("preview");
    el.className = "resume-paper tpl-" + state.template;
    const contact = [p.email, p.phone, p.address, p.linkedin_url, p.portfolio_url].filter(Boolean)
      .map((c) => `<span>${esc(c)}</span>`).join("");
    let html = `<div class="rp-header"><h2 class="rp-name">${esc(p.full_name) || '<span class="rp-empty">Your name</span>'}</h2>
      ${state.target_role ? `<div class="rp-headline">${esc(state.target_role)}</div>` : ""}
      ${contact ? `<div class="rp-contact">${contact}</div>` : ""}</div>`;
    const section = (title, body) => `<div class="rp-section"><h3 class="rp-heading">${title}</h3>${body}</div>`;
    const row = (title, dates) => `<div class="rp-row"><div class="rp-title">${title}</div>${dates ? `<div class="rp-date">${esc(dates)}</div>` : ""}</div>`;
    const bullets = (arr) => (arr.length ? `<ul>${arr.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "");
    const filled = (key) => state[key].filter((e) => Object.entries(e).some(([k, v]) => !["category", "level", "current"].includes(k) && v));

    if (p.summary) html += section("Professional Summary", p.summary.split("\n").filter((x) => x.trim()).map((x) => `<p>${esc(x)}</p>`).join(""));
    const exp = filled("experience");
    if (exp.length) html += section("Experience", exp.map((e) => `<div class="rp-entry">
        ${row(`${esc(e.job_title)}${e.company ? " — " + esc(e.company) : ""}`, dateRange(e))}
        ${e.location ? `<div class="rp-sub">${esc(e.location)}</div>` : ""}
        ${bullets(lines(e.responsibilities))}
        ${lines(e.achievements).length ? `<p><strong>Key achievements</strong></p>${bullets(lines(e.achievements))}` : ""}</div>`).join(""));
    const edu = filled("education");
    if (edu.length) html += section("Education", edu.map((e) => `<div class="rp-entry">
        ${row(`${esc(e.degree)}${e.field ? " in " + esc(e.field) : ""}`, dateRange(e))}
        <div class="rp-sub">${esc(e.institution)}${e.grade ? "  ·  Grade: " + esc(e.grade) : ""}</div></div>`).join(""));
    const prj = filled("projects");
    if (prj.length) html += section("Projects", prj.map((e) => `<div class="rp-entry">
        <div class="rp-title">${esc(e.title)}</div>
        ${e.technologies ? `<div class="rp-sub">Technologies: ${esc(e.technologies)}</div>` : ""}
        ${(e.description || "").split("\n").filter((x) => x.trim()).map((x) => `<p>${esc(x)}</p>`).join("")}
        ${e.url ? `<div class="rp-sub">${esc(e.url)}</div>` : ""}</div>`).join(""));
    const sk = filled("skills");
    if (sk.length) {
      const groups = [["technical", "Technical skills"], ["soft", "Soft skills"], ["language", "Languages"]];
      html += section("Skills", groups.map(([cat, label]) => {
        const items = sk.filter((s) => s.category === cat);
        return items.length ? `<p><strong>${label}:</strong> ${items.map((s) => esc(s.name) + (s.level ? ` (${esc(s.level)})` : "")).join(", ")}</p>` : "";
      }).join(""));
    }
    const cert = filled("certifications");
    if (cert.length) html += section("Certifications", cert.map((c) => `<div class="rp-entry"><p><strong>${esc(c.name)}</strong>${c.issuer ? " — " + esc(c.issuer) : ""}${c.issue_date ? ` (${esc(fmtMonth(c.issue_date))})` : ""}</p>
        ${c.url ? `<div class="rp-sub">Credential: ${esc(c.url)}</div>` : ""}</div>`).join(""));
    el.innerHTML = html;
    renderChecklist();
  }

  function renderChecklist() {
    const box = document.getElementById("finishChecklist");
    if (!box) return;
    const p = state.personal;
    const items = [
      [!!p.full_name, "Full name"], [!!(p.email || p.phone), "Contact details"], [!!p.summary, "Professional summary"],
      [state.experience.length > 0 || state.projects.length > 0, "Experience or projects"],
      [state.education.length > 0, "Education"], [state.skills.length >= 3, "At least 3 skills"],
    ];
    box.innerHTML = items.map(([ok, label]) => `<li class="${ok ? "" : "text-muted"}">${ok ? "✓" : "○"} ${esc(label)}</li>`).join("");
  }

  // ------------------------------------------------------------------ lists
  function renderList(key) {
    const container = document.querySelector(`[data-list="${key}"]`);
    const tpl = document.getElementById("entry-" + key);
    container.innerHTML = "";
    state[key].forEach((entry, index) => {
      const card = document.createElement("div");
      card.className = "entry-card";
      card.dataset.index = index;
      card.innerHTML = `<div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="small">${LIST_TITLES[key]} ${index + 1}</strong>
          <div class="btn-group btn-group-sm">
            <button type="button" class="btn btn-light" data-move="-1" aria-label="Move up" ${index === 0 ? "disabled" : ""}><i class="bi bi-arrow-up"></i></button>
            <button type="button" class="btn btn-light" data-move="1" aria-label="Move down" ${index === state[key].length - 1 ? "disabled" : ""}><i class="bi bi-arrow-down"></i></button>
            <button type="button" class="btn btn-light text-danger" data-remove aria-label="Remove"><i class="bi bi-trash"></i></button>
          </div></div>`;
      card.appendChild(tpl.content.cloneNode(true));
      card.querySelectorAll("[data-f]").forEach((input) => {
        const f = input.dataset.f;
        // link the visible label to its input (screen readers, click-to-focus); ids are unique per entry
        input.id = `${key}-${index}-${f}`;
        const label = input.parentElement && input.parentElement.querySelector("label");
        if (label && !label.contains(input)) label.htmlFor = input.id;
        if (input.type === "checkbox") input.checked = !!entry[f];
        else input.value = entry[f] == null ? "" : entry[f];
      });
      syncCurrent(card, entry);
      container.appendChild(card);
    });
    document.querySelector(`[data-empty="${key}"]`).classList.toggle("d-none", state[key].length > 0);
  }

  function syncCurrent(card, entry) {
    const end = card.querySelector('[data-f="end"]');
    if (end && "current" in entry) { end.disabled = !!entry.current; if (entry.current) end.value = ""; }
  }

  function listContext(el) {
    const card = el.closest(".entry-card");
    const list = el.closest("[data-list]");
    return card && list ? { key: list.dataset.list, index: parseInt(card.dataset.index, 10), card } : null;
  }

  // ------------------------------------------------------------------ saving
  let dirty = false, saving = false, timer = null;
  const statusEl = document.getElementById("saveStatus");
  const errorsEl = document.getElementById("saveErrors");
  function setStatus(kind, text) {
    const icons = { ok: "check-circle", busy: "arrow-repeat", dirty: "pencil", error: "exclamation-triangle" };
    const cls = { ok: "text-success", busy: "text-muted", dirty: "text-warning", error: "text-danger" };
    statusEl.className = "save-status " + cls[kind];
    statusEl.innerHTML = `<i class="bi bi-${icons[kind]} me-1"></i>${esc(text)}`;
  }
  function changed() {
    rev += 1;
    dirty = true;
    setStatus("dirty", "Unsaved changes");
    renderPreview();
    clearTimeout(timer);
    timer = setTimeout(save, 2500);
  }
  // Revisions make saving race-free: edits typed while a save is in flight keep the page "dirty"
  // and trigger another save, and overlapping save() calls wait for the running one.
  let rev = 0, savedRev = 0, inflight = null;
  async function save() {
    clearTimeout(timer);
    if (inflight) { await inflight; return rev === savedRev ? true : save(); }
    inflight = doSave();
    try { return await inflight; } finally { inflight = null; }
  }
  async function doSave() {
    saving = true;
    const sending = rev;
    setStatus("busy", "Saving…");
    try {
      const res = await window.CareerAI.postJSON(cfg.saveUrl, state);
      savedRev = Math.max(savedRev, sending);
      dirty = rev !== savedRev;
      errorsEl.classList.add("d-none");
      document.getElementById("pageTitle").textContent = state.title;
      if (dirty) {
        setStatus("dirty", "Unsaved changes");
        timer = setTimeout(save, 1000);
      } else {
        // the server time is UTC; show the user's own clock time
        setStatus("ok", "Saved at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      }
      return true;
    } catch (err) {
      setStatus("error", "Not saved");
      const details = err.body && err.body.errors ? err.body.errors : [];
      errorsEl.innerHTML = `<strong>${esc(err.message)}</strong>` +
        (details.length ? `<ul class="mb-0 mt-1">${details.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : "");
      errorsEl.classList.remove("d-none");
      return false;
    } finally {
      saving = false;
    }
  }
  window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  document.getElementById("saveBtn").addEventListener("click", save);

  // Forms that need the latest data saved first (PDF download, analysis)
  document.querySelectorAll("form[data-save-first]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      if (form.dataset.saved === "1") return;
      e.preventDefault();
      if (dirty && !(await save())) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      form.dataset.saved = "1";
      if (form.dataset.busyMessage) window.CareerAI.showLoading(form.dataset.busyMessage);
      form.submit();
      setTimeout(() => { form.dataset.saved = ""; }, 3000);
    });
  });
  document.querySelectorAll("[data-submit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const form = document.querySelector(btn.dataset.submit === "pdf"
        ? 'form[action$="/pdf"]' : 'form[action$="/analyze"]');
      form.requestSubmit();
    });
  });

  // ------------------------------------------------------------------ inputs
  document.querySelectorAll("[data-path]").forEach((input) => {
    input.value = getPath(input.dataset.path) || "";
    input.addEventListener("input", () => { setPath(input.dataset.path, input.value); changed(); });
  });
  document.querySelectorAll('input[name="template"]').forEach((radio) => {
    radio.checked = radio.value === state.template;
    radio.addEventListener("change", () => { state.template = radio.value; changed(); });
  });

  document.addEventListener("input", (e) => {
    const f = e.target.dataset && e.target.dataset.f;
    const ctx = f && listContext(e.target);
    if (!ctx) return;
    const entry = state[ctx.key][ctx.index];
    entry[f] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (f === "current") { syncCurrent(ctx.card, entry); if (entry.current) entry.end = ""; }
    changed();
  });

  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) {
      const key = add.dataset.add;
      state[key].push({ ...BLANK[key] });
      renderList(key);
      const cards = document.querySelectorAll(`[data-list="${key}"] .entry-card`);
      const first = cards[cards.length - 1].querySelector("input, textarea");
      if (first) first.focus();
      changed();
      return;
    }
    const remove = e.target.closest("[data-remove]");
    const move = e.target.closest("[data-move]");
    if (remove || move) {
      const ctx = listContext(remove || move);
      if (remove) state[ctx.key].splice(ctx.index, 1);
      else {
        const to = ctx.index + parseInt(move.dataset.move, 10);
        const arr = state[ctx.key];
        [arr[ctx.index], arr[to]] = [arr[to], arr[ctx.index]];
      }
      renderList(ctx.key);
      changed();
    }
  });

  // ------------------------------------------------------------------ steps
  let step = 0;
  const steps = document.querySelectorAll(".step");
  function showStep(n) {
    step = Math.max(0, Math.min(steps.length - 1, n));
    steps.forEach((s) => s.classList.toggle("d-none", parseInt(s.dataset.step, 10) !== step));
    document.querySelectorAll("#stepNav [data-step]").forEach((b) => b.classList.toggle("active", parseInt(b.dataset.step, 10) === step));
    document.getElementById("prevBtn").disabled = step === 0;
    const next = document.getElementById("nextBtn");
    next.classList.toggle("invisible", step === steps.length - 1);
    if (dirty) save();
  }
  document.querySelectorAll("#stepNav [data-step]").forEach((b) => b.addEventListener("click", () => showStep(parseInt(b.dataset.step, 10))));
  document.getElementById("prevBtn").addEventListener("click", () => showStep(step - 1));
  document.getElementById("nextBtn").addEventListener("click", () => showStep(step + 1));

  // ------------------------------------------------------------------ AI writing assistant
  function aiContext(field, ctx) {
    if (field === "summary") {
      return {
        "target role": state.target_role,
        "skills": state.skills.map((s) => s.name).join(", "),
        "experience": state.experience.map((e) => `${e.job_title} at ${e.company}`).join("; "),
        "education": state.education.map((e) => `${e.degree} ${e.field ? "in " + e.field : ""}, ${e.institution}`).join("; "),
      };
    }
    const e = state[ctx.key][ctx.index];
    if (ctx.key === "experience") return { "job title": e.job_title, "company": e.company };
    return { "project title": e.title, "technologies": e.technologies };
  }

  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-ai]");
    if (!btn) return;
    const field = btn.dataset.ai, mode = btn.dataset.mode;
    const wrap = btn.closest(".ai-field");
    const textarea = wrap.querySelector("textarea");
    const ctx = listContext(btn);
    const old = wrap.querySelector(".ai-suggestion");
    if (old) old.remove();
    const box = document.createElement("div");
    box.className = "ai-suggestion small";
    box.innerHTML = `<span class="spinner-border spinner-border-sm text-primary me-2"></span>The AI is ${mode === "grammar" ? "checking grammar" : "improving your wording"}…`;
    wrap.appendChild(box);
    wrap.querySelectorAll("[data-ai]").forEach((b) => { b.disabled = true; });
    try {
      const res = await window.CareerAI.postJSON(cfg.improveUrl, { field, mode, text: textarea.value, context: aiContext(field, ctx) });
      const warn = res.new_numbers && res.new_numbers.length
        ? `<div class="alert alert-warning py-1 px-2 mb-2"><i class="bi bi-exclamation-triangle me-1"></i>This suggestion contains numbers you did not write (${res.new_numbers.map(esc).join(", ")}). Only accept it if they are true.</div>` : "";
      box.innerHTML = `<div class="fw-semibold mb-1"><i class="bi bi-stars text-purple me-1"></i>Suggestion — review before accepting</div>
        <pre></pre>${warn}
        ${res.notes && res.notes.length ? `<ul class="mb-2 ps-3 text-muted">${res.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
        <div class="d-flex gap-2"><button type="button" class="btn btn-primary btn-sm" data-accept>Accept</button>
        <button type="button" class="btn btn-light btn-sm" data-discard>Discard</button></div>`;
      box.querySelector("pre").textContent = res.suggestion;
      box.querySelector("[data-accept]").addEventListener("click", () => {
        textarea.value = res.suggestion;
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        box.remove();
      });
      box.querySelector("[data-discard]").addEventListener("click", () => box.remove());
    } catch (err) {
      box.innerHTML = `<span class="text-danger"><i class="bi bi-exclamation-octagon me-1"></i>${esc(err.message)}</span>
        <button type="button" class="btn btn-link btn-sm p-0 ms-2" data-discard>Close</button>`;
      box.querySelector("[data-discard]").addEventListener("click", () => box.remove());
    } finally {
      wrap.querySelectorAll("[data-ai]").forEach((b) => { b.disabled = false; });
    }
  });

  const suggestBtn = document.getElementById("suggestSkillsBtn");
  suggestBtn.addEventListener("click", async () => {
    const box = document.getElementById("skillSuggestions");
    if (dirty && !(await save())) return;
    suggestBtn.disabled = true;
    box.innerHTML = `<div class="ai-suggestion small"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Reading your resume for demonstrated skills…</div>`;
    try {
      const res = await window.CareerAI.postJSON(cfg.skillsUrl, {});
      if (!res.skills.length) {
        box.innerHTML = `<div class="ai-suggestion small">No additional skills found in your resume text — your skills section already covers it.</div>`;
        return;
      }
      box.innerHTML = `<div class="ai-suggestion small"><div class="fw-semibold mb-2"><i class="bi bi-stars text-purple me-1"></i>Skills your resume demonstrates — add only those you genuinely have</div>
        ${res.skills.map((s, i) => `<div class="d-flex align-items-start gap-2 mb-2"><button type="button" class="btn btn-soft btn-sm" data-add-skill="${i}">+ ${esc(s.name)}</button>
          <span class="text-muted">${esc(s.evidence)}</span></div>`).join("")}</div>`;
      box.querySelectorAll("[data-add-skill]").forEach((b) => b.addEventListener("click", () => {
        const s = res.skills[parseInt(b.dataset.addSkill, 10)];
        state.skills.push({ name: s.name, category: s.category, level: "" });
        renderList("skills");
        b.disabled = true; b.textContent = "✓ " + s.name;
        changed();
      }));
    } catch (err) {
      box.innerHTML = `<div class="ai-suggestion small text-danger">${esc(err.message)}</div>`;
    } finally {
      suggestBtn.disabled = false;
    }
  });

  // ------------------------------------------------------------------ init
  Object.keys(BLANK).forEach(renderList);
  renderPreview();
  showStep(0);
  if (window.location.hash === "#feedback") showStep(7);
})();
