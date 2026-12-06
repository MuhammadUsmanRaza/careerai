"use strict";
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { makeApp, createStudent, createAdmin, login, samplePdf, csrfFrom, request } = require("./helpers");

describe("admin", () => {
  let ctx, admin;
  beforeEach(async () => {
    ctx = await makeApp();
    await createAdmin(ctx.db);
    ctx.student = await createStudent(ctx.models);
    admin = await login(ctx.app, "admin@example.com", "Adm1nPass!");
  });

  test("every admin page renders", async () => {
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    await s.post("/resume/").attach("resume", await samplePdf(), "cv.pdf");
    await s.post("/interview/").type("form").send({ job_role: "Python Developer", difficulty: "Easy", total_questions: "3" });
    const job = await ctx.models.Job.findOne();
    for (const url of ["/admin/", "/admin/users", "/admin/users?q=sara", `/admin/users/${ctx.student.id}`, "/admin/activity",
      "/admin/activity?tab=interviews", "/admin/jobs", "/admin/jobs/new", `/admin/jobs/${job.id}/edit`, "/admin/skills"]) {
      const r = await admin.get(url);
      assert.equal(r.status, 200, url);
    }
    assert.match((await admin.get("/admin/users")).text, /Sara Student/);
  });

  test("pagination", async () => {
    for (let i = 0; i < 20; i++) await createStudent(ctx.models, { email: `s${i}@example.com`, name: `Student ${i}` });
    const p1 = await admin.get("/admin/users");
    assert.match(p1.text, /page=2/);
    const p2 = await admin.get("/admin/users?page=2");
    assert.equal(p2.status, 200);
  });

  test("deactivate, reactivate and delete a student", async () => {
    await admin.post(`/admin/users/${ctx.student.id}/toggle`);
    await ctx.student.reload();
    assert.equal(ctx.student.is_active_account, false);
    await admin.post(`/admin/users/${ctx.student.id}/toggle`);
    await ctx.student.reload();
    assert.equal(ctx.student.is_active_account, true);
    await admin.post(`/admin/users/${ctx.student.id}/delete`);
    assert.equal(await ctx.models.User.count({ where: { role: "student" } }), 0);
  });

  test("admins cannot be deactivated or deleted", async () => {
    const me = await ctx.models.User.findOne({ where: { role: "admin" } });
    await admin.post(`/admin/users/${me.id}/toggle`);
    await admin.post(`/admin/users/${me.id}/delete`);
    await me.reload();
    assert.equal(me.is_active_account, true);
  });

  test("job CRUD with skills", async () => {
    const r = await admin.post("/admin/jobs/new").type("form").send({
      title: "Test Engineer", company: "Sample Co", location: "Remote", job_type: "Remote", experience_level: "Junior",
      description: "Testing things.", required_skills: "Python, python, Pytest Tooling", preferred_skills: "Git", is_active: "y",
    });
    assert.equal(r.status, 302);
    const job = await ctx.models.Job.findOne({ where: { title: "Test Engineer" }, include: [{ association: "skills", include: ["skill"] }] });
    assert.deepEqual(job.skills.map((s) => `${s.skill.name}:${s.importance}`).sort(), ["Git:preferred", "Pytest Tooling:required", "Python:required"]);
    assert.equal(job.is_sample, false);
    const edit = await admin.get(`/admin/jobs/${job.id}/edit`);
    assert.match(edit.text, /value="Python, Pytest Tooling"/);
    await admin.post(`/admin/jobs/${job.id}/toggle`);
    await job.reload();
    assert.equal(job.is_active, false);
    await admin.post(`/admin/jobs/${job.id}/delete`);
    assert.equal(await ctx.models.Job.count({ where: { title: "Test Engineer" } }), 0);
  });

  test("skills: add, duplicate check, rename category, move, delete", async () => {
    await admin.post("/admin/skills").type("form").send({ "new-name": "Rust", "new-category": "Programming Languages", "new-submit": "1" });
    assert.ok(await ctx.models.Skill.findOne({ where: { name: "Rust" } }));
    await admin.post("/admin/skills").type("form").send({ "new-name": "rust", "new-category": "X", "new-submit": "1" });
    assert.equal(await ctx.models.Skill.count({ where: { name: "rust" } }), 0);
    await admin.post("/admin/skills").type("form").send({ "cat-old_category": "Design", "cat-new_category": "UX & Design", "cat-submit": "1" });
    assert.equal(await ctx.models.Skill.count({ where: { category: "Design" } }), 0);
    const rust = await ctx.models.Skill.findOne({ where: { name: "Rust" } });
    await admin.post(`/admin/skills/${rust.id}/category`).type("form").send({ category: "Systems" });
    await rust.reload();
    assert.equal(rust.category, "Systems");
    await admin.post(`/admin/skills/${rust.id}/delete`);
    assert.equal(await ctx.models.Skill.count({ where: { name: "Rust" } }), 0);
  });

  test("role separation", async () => {
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await s.get("/admin/")).status, 403);
    assert.equal((await s.post(`/admin/users/${ctx.student.id}/delete`)).status, 403);
    assert.equal((await admin.get("/resume/")).status, 403);
    assert.equal((await admin.get("/dashboard")).headers.location, "/admin/");
  });
});

describe("security", () => {
  test("CSRF token is required for every POST", async () => {
    const ctx = await makeApp({ CSRF_ENABLED: true });
    await createStudent(ctx.models);
    const agent = request.agent(ctx.app);
    const page = await agent.get("/auth/login");
    const token = csrfFrom(page.text);
    assert.ok(token);
    const missing = await agent.post("/auth/login").type("form").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(missing.status, 400);
    assert.match(missing.text, /Security check failed/);
    const ok = await agent.post("/auth/login").type("form").send({ email: "student@example.com", password: "Passw0rd!", csrf_token: token });
    assert.equal(ok.status, 302);
    // JSON endpoints use the X-CSRFToken header
    const dash = await agent.get("/resume/");
    const t2 = csrfFrom(dash.text);
    const noHeader = await agent.post("/interview/1/answer").send({ answer: "x" });
    assert.equal(noHeader.status, 400);
    assert.equal(noHeader.body.ok, false);
    const withHeader = await agent.post("/interview/1/answer").set("X-CSRFToken", t2).send({ answer: "x" });
    assert.equal(withHeader.status, 404);
    // multipart uploads are checked after parsing
    const up = await agent.post("/resume/").attach("resume", await samplePdf(), "cv.pdf");
    assert.equal(up.status, 400);
    const up2 = await agent.post("/resume/").field("csrf_token", t2).attach("resume", await samplePdf(), "cv.pdf");
    assert.equal(up2.status, 302);
  });

  test("multipart requests cannot skip the CSRF check on non-upload routes", async () => {
    const ctx = await makeApp({ CSRF_ENABLED: true });
    const victim = await createStudent(ctx.models, { email: "victim@example.com" });
    await createAdmin(ctx.db);
    const admin = request.agent(ctx.app);
    const token = csrfFrom((await admin.get("/auth/login")).text);
    await admin.post("/auth/login").type("form").send({ email: "admin@example.com", password: "Adm1nPass!", csrf_token: token });
    assert.equal((await admin.post(`/admin/users/${victim.id}/delete`).field("x", "1")).status, 400);
    assert.equal((await admin.post(`/admin/users/${victim.id}/delete`).field("csrf_token", token)).status, 400);
    assert.ok(await ctx.models.User.findByPk(victim.id), "the student must not be deleted");
    const ok = await admin.post(`/admin/users/${victim.id}/toggle`).set("X-CSRFToken", token).field("x", "1");
    assert.equal(ok.status, 302, "the header token is still accepted");
  });

  test("odd request bodies give 4xx, never 500", async () => {
    const ctx = await makeApp();
    await createStudent(ctx.models);
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await s.post("/builder/new").set("Content-Type", "text/plain").send("hi")).status, 302);
    assert.equal((await s.post("/interview/1/answer").set("Content-Type", "application/json").send("{bad")).status, 400);
    const pdf = await samplePdf();
    assert.equal((await s.post("/resume/").attach("other", pdf, "a.pdf")).status, 400);
    assert.equal((await s.post("/resume/").attach("resume", pdf, "a.pdf").attach("resume", pdf, "b.pdf")).status, 400);
    await s.post("/builder/new").type("form").send({ template: "modern", title: "X" });
    const g = await ctx.models.GeneratedResume.findOne();
    assert.equal((await s.post(`/builder/${g.id}/save`).send({ title: "t", template: " ", personal: { full_name: "x" } })).status, 400);
    const r = await s.get("/jobs/?q=Py%00thon");
    assert.equal(r.status, 200);
    assert.match(r.text, /Junior Python Developer/, "NUL characters are removed from input");
  });

  test("security headers, CSP nonce and cookie flags", async () => {
    const ctx = await makeApp();
    const r = await request(ctx.app).get("/");
    assert.equal(r.headers["x-frame-options"], "DENY");
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    const nonce = r.headers["content-security-policy"].match(/'nonce-([^']+)'/)[1];
    for (const tag of r.text.match(/<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>/g) || []) {
      assert.match(tag, new RegExp(`nonce="${nonce}"`), tag);
    }
    assert.equal(r.headers["x-powered-by"], undefined);
    await createStudent(ctx.models);
    const login = await request(ctx.app).post("/auth/login").type("form").send({ email: "student@example.com", password: "Passw0rd!" });
    const cookie = login.headers["set-cookie"].join(";");
    assert.match(cookie, /httponly/i);
    assert.match(cookie, /samesite=lax/i);
  });

  test("error pages: 404, 405, bad ids", async () => {
    const ctx = await makeApp();
    assert.equal((await request(ctx.app).get("/does-not-exist")).status, 404);
    assert.equal((await request(ctx.app).get("/auth/logout")).status, 405);
    await createStudent(ctx.models);
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await s.get("/resume/abc")).status, 404);
    assert.equal((await s.get("/resume/99999")).status, 404);
    const json = await s.get("/nope").set("Accept", "application/json");
    assert.equal(json.body.ok, false);
  });

  test("unauthenticated fetch calls get JSON 401", async () => {
    const ctx = await makeApp();
    const r = await request(ctx.app).post("/interview/1/answer").send({ answer: "hi" });
    assert.equal(r.status, 401);
    assert.equal(r.body.ok, false);
  });

  test("user text is escaped in pages", async () => {
    const ctx = await makeApp();
    await createStudent(ctx.models, { name: "<script>alert(1)</script>" });
    const s = await login(ctx.app, "student@example.com", "Passw0rd!");
    const page = await s.get("/profile");
    assert.doesNotMatch(page.text, /<script>alert\(1\)<\/script>/);
    assert.match(page.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });
});
