"use strict";
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { makeApp, createStudent, createAdmin, login, samplePdf, csrfToken, request } = require("./helpers");

describe("admin", () => {
  let ctx, admin;
  beforeEach(async () => {
    ctx = await makeApp();
    await createAdmin(ctx.db);
    ctx.student = await createStudent(ctx.models);
    admin = await login(ctx.app, "admin@example.com", "Adm1nPass!");
  });

  test("every admin endpoint responds", async () => {
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    await s.post("/api/resumes").attach("resume", await samplePdf(), "cv.pdf");
    await s.post("/api/interviews").send({ job_role: "Python Developer", difficulty: "Easy", total_questions: "3" });
    const job = await ctx.models.Job.findOne();
    for (const url of ["/api/admin/stats", "/api/admin/users", "/api/admin/users?q=sara", `/api/admin/users/${ctx.student.id}`,
      "/api/admin/activity", "/api/admin/activity?tab=interviews", "/api/admin/jobs", `/api/admin/jobs/${job.id}`, "/api/admin/skills"]) {
      const r = await admin.get(url);
      assert.equal(r.status, 200, url);
      assert.equal(r.body.ok, true, url);
    }
    const stats = (await admin.get("/api/admin/stats")).body;
    assert.equal(stats.stats.students, 1);
    assert.equal(stats.stats.analyses, 1);
    assert.equal(stats.charts.registrations.counts.length, 14);
    const users = (await admin.get("/api/admin/users")).body;
    assert.equal(users.users[0].full_name, "Sara Student");
    const detail = (await admin.get(`/api/admin/users/${ctx.student.id}`)).body;
    assert.equal(detail.analyses.length, 1);
    assert.equal(detail.analyses[0].extracted_text, undefined, "resume text stays private");
    const activity = (await admin.get("/api/admin/activity?tab=interviews")).body;
    assert.equal(activity.items[0].user.full_name, "Sara Student");
  });

  test("pagination", async () => {
    for (let i = 0; i < 20; i++) await createStudent(ctx.models, { email: `s${i}@example.com`, name: `Student ${i}` });
    const p1 = (await admin.get("/api/admin/users")).body;
    assert.equal(p1.pagination.total, 21);
    assert.equal(p1.pagination.has_next, true);
    const p2 = (await admin.get("/api/admin/users?page=2")).body;
    assert.equal(p2.pagination.page, 2);
    assert.equal(p2.pagination.has_prev, true);
    assert.equal(p1.users.length + p2.users.length, 21);
  });

  test("deactivate, reactivate and delete a student", async () => {
    const off = await admin.post(`/api/admin/users/${ctx.student.id}/toggle`);
    assert.equal(off.body.is_active_account, false);
    await ctx.student.reload();
    assert.equal(ctx.student.is_active_account, false);
    await admin.post(`/api/admin/users/${ctx.student.id}/toggle`);
    await ctx.student.reload();
    assert.equal(ctx.student.is_active_account, true);
    assert.equal((await admin.delete(`/api/admin/users/${ctx.student.id}`)).status, 200);
    assert.equal(await ctx.models.User.count({ where: { role: "student" } }), 0);
  });

  test("admins cannot be deactivated or deleted", async () => {
    const me = await ctx.models.User.findOne({ where: { role: "admin" } });
    assert.equal((await admin.post(`/api/admin/users/${me.id}/toggle`)).status, 403);
    assert.equal((await admin.delete(`/api/admin/users/${me.id}`)).status, 403);
    await me.reload();
    assert.equal(me.is_active_account, true);
  });

  test("job CRUD with skills", async () => {
    const r = await admin.post("/api/admin/jobs").send({
      title: "Test Engineer", company: "Sample Co", location: "Remote", job_type: "Remote", experience_level: "Junior",
      description: "Testing things.", required_skills: "Python, python, Pytest Tooling", preferred_skills: "Git", is_sample: false, is_active: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const job = await ctx.models.Job.findByPk(r.body.id, { include: [{ association: "skills", include: ["skill"] }] });
    assert.deepEqual(job.skills.map((s) => `${s.skill.name}:${s.importance}`).sort(), ["Git:preferred", "Pytest Tooling:required", "Python:required"]);
    assert.equal(job.is_sample, false);
    const edit = (await admin.get(`/api/admin/jobs/${job.id}`)).body;
    assert.equal(edit.job.required_skills, "Python, Pytest Tooling");
    assert.ok(edit.job_types.includes("Remote"));
    const invalid = await admin.put(`/api/admin/jobs/${job.id}`).send({ ...edit.job, title: "", apply_url: "not a url" });
    assert.equal(invalid.status, 422);
    assert.ok(invalid.body.errors.title && invalid.body.errors.apply_url);
    const upd = await admin.put(`/api/admin/jobs/${job.id}`).send({ ...edit.job, title: "QA Engineer", preferred_skills: "" });
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    await job.reload();
    assert.equal(job.title, "QA Engineer");
    const t = await admin.post(`/api/admin/jobs/${job.id}/toggle`);
    assert.equal(t.body.is_active, false);
    await admin.delete(`/api/admin/jobs/${job.id}`);
    assert.equal(await ctx.models.Job.count({ where: { title: "QA Engineer" } }), 0);
  });

  test("skills: add, duplicate check, rename category, move, delete", async () => {
    assert.equal((await admin.post("/api/admin/skills").send({ name: "Rust", category: "Programming Languages" })).status, 201);
    assert.ok(await ctx.models.Skill.findOne({ where: { name: "Rust" } }));
    const dup = await admin.post("/api/admin/skills").send({ name: "rust", category: "X" });
    assert.equal(dup.status, 422);
    assert.match(dup.body.errors.name[0], /already exists/);
    const ren = await admin.post("/api/admin/skills/rename-category").send({ old_category: "Design", new_category: "UX & Design" });
    assert.equal(ren.status, 200, JSON.stringify(ren.body));
    assert.equal(await ctx.models.Skill.count({ where: { category: "Design" } }), 0);
    const badRename = await admin.post("/api/admin/skills/rename-category").send({ old_category: "No Such Category", new_category: "X" });
    assert.equal(badRename.status, 422);
    const rust = await ctx.models.Skill.findOne({ where: { name: "Rust" } });
    await admin.patch(`/api/admin/skills/${rust.id}`).send({ category: "Systems" });
    await rust.reload();
    assert.equal(rust.category, "Systems");
    await admin.delete(`/api/admin/skills/${rust.id}`);
    assert.equal(await ctx.models.Skill.count({ where: { name: "Rust" } }), 0);
    const list = (await admin.get("/api/admin/skills")).body;
    assert.ok(list.categories.includes("UX & Design"));
  });

  test("role separation", async () => {
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await s.get("/api/admin/stats")).status, 403);
    assert.equal((await s.delete(`/api/admin/users/${ctx.student.id}`)).status, 403);
    assert.ok(await ctx.models.User.findByPk(ctx.student.id));
    assert.equal((await admin.get("/api/resumes")).status, 403);
    assert.equal((await admin.get("/api/dashboard")).status, 403, "administrators use the admin dashboard");
  });
});

describe("security", () => {
  test("CSRF token is required for every state-changing request", async () => {
    const ctx = await makeApp({ CSRF_ENABLED: true });
    await createStudent(ctx.models);
    const agent = request.agent(ctx.app);
    const token = await csrfToken(agent);
    assert.ok(token);
    const missing = await agent.post("/api/auth/login").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.ok, false);
    assert.match(missing.body.error, /security token/);
    const ok = await agent.post("/api/auth/login").set("X-CSRF-Token", token).send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(ok.status, 200);
    // the session token after login (the login re-issues the session)
    const t2 = ok.body.csrf_token;
    const noHeader = await agent.post("/api/interviews/1/answer").send({ answer: "x" });
    assert.equal(noHeader.status, 400);
    const withHeader = await agent.post("/api/interviews/1/answer").set("X-CSRF-Token", t2).send({ answer: "x" });
    assert.equal(withHeader.status, 404);
    assert.equal((await agent.delete("/api/resumes/1")).status, 400, "DELETE is protected too");
    // multipart uploads are checked after parsing
    const up = await agent.post("/api/resumes").attach("resume", await samplePdf(), "cv.pdf");
    assert.equal(up.status, 400);
    const up2 = await agent.post("/api/resumes").set("X-CSRF-Token", t2).attach("resume", await samplePdf(), "cv.pdf");
    assert.equal(up2.status, 201, JSON.stringify(up2.body));
  });

  test("multipart requests cannot skip the CSRF check on non-upload routes", async () => {
    const ctx = await makeApp({ CSRF_ENABLED: true });
    const victim = await createStudent(ctx.models, { email: "victim@example.com" });
    await createAdmin(ctx.db);
    const admin = request.agent(ctx.app);
    const pre = await csrfToken(admin);
    const token = (await admin.post("/api/auth/login").set("X-CSRF-Token", pre).send({ email: "admin@example.com", password: "Adm1nPass!" })).body.csrf_token;
    assert.equal((await admin.post(`/api/admin/users/${victim.id}/toggle`).field("x", "1")).status, 400);
    assert.equal((await admin.post(`/api/admin/users/${victim.id}/toggle`).field("csrf_token", "forged")).status, 400);
    await victim.reload();
    assert.equal(victim.is_active_account, true, "the student must not be changed");
    const ok = await admin.post(`/api/admin/users/${victim.id}/toggle`).set("X-CSRF-Token", token).field("x", "1");
    assert.equal(ok.status, 200, "the header token is still accepted");
  });

  test("odd request bodies give 4xx, never 500", async () => {
    const ctx = await makeApp();
    await createStudent(ctx.models);
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await s.post("/api/builder").set("Content-Type", "text/plain").send("hi")).status, 422);
    assert.equal((await s.post("/api/interviews/1/answer").set("Content-Type", "application/json").send("{bad")).status, 400);
    const pdf = await samplePdf();
    assert.equal((await s.post("/api/resumes").attach("other", pdf, "a.pdf")).status, 400);
    assert.equal((await s.post("/api/resumes").attach("resume", pdf, "a.pdf").attach("resume", pdf, "b.pdf")).status, 400);
    const created = await s.post("/api/builder").send({ template: "modern", title: "X" });
    assert.equal((await s.put(`/api/builder/${created.body.id}`).send({ title: "t", template: " ", personal: { full_name: "x" } })).status, 422);
    assert.equal((await s.put(`/api/builder/${created.body.id}`).send([1, 2])).status, 422);
    const r = await s.get("/api/jobs?q=Py%00thon");
    assert.equal(r.status, 200);
    assert.ok(r.body.results.some((x) => x.job.title === "Junior Python Developer"), "NUL characters are removed from input");
  });

  test("security headers and cookie flags", async () => {
    const ctx = await makeApp();
    const r = await request(ctx.app).get("/api/auth/me");
    assert.equal(r.headers["x-frame-options"], "DENY");
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    assert.match(r.headers["content-security-policy"], /script-src 'self'/);
    assert.doesNotMatch(r.headers["content-security-policy"], /unsafe-inline'[^;]*script|script-src[^;]*unsafe-inline/);
    assert.equal(r.headers["x-powered-by"], undefined);
    await createStudent(ctx.models);
    const res = await request(ctx.app).post("/api/auth/login").send({ email: "student@example.com", password: "Passw0rd!" });
    const cookie = res.headers["set-cookie"].join(";");
    assert.match(cookie, /httponly/i);
    assert.match(cookie, /samesite=lax/i);
  });

  test("errors: 404, 405, bad ids — always JSON", async () => {
    const ctx = await makeApp();
    const nf = await request(ctx.app).get("/api/does-not-exist");
    assert.equal(nf.status, 404);
    assert.equal(nf.body.ok, false);
    assert.equal((await request(ctx.app).get("/api/auth/logout")).status, 405);
    await createStudent(ctx.models);
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await s.get("/api/resumes/abc")).status, 404);
    assert.equal((await s.get("/api/resumes/99999")).status, 404);
  });

  test("unauthenticated API calls get JSON 401", async () => {
    const ctx = await makeApp();
    const r = await request(ctx.app).post("/api/interviews/1/answer").send({ answer: "hi" });
    assert.equal(r.status, 401);
    assert.equal(r.body.ok, false);
    assert.equal(r.body.retryable, false);
    assert.equal((await request(ctx.app).get("/api/dashboard")).status, 401);
  });

  test("user text is returned as data, never as HTML", async () => {
    const ctx = await makeApp();
    await createStudent(ctx.models, { name: "<script>alert(1)</script>" });
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    const r = await s.get("/api/profile");
    assert.match(r.headers["content-type"], /application\/json/);
    assert.equal(r.body.profile.full_name, "<script>alert(1)</script>", "React escapes it when rendering");
  });
});
