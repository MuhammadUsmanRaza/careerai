"use strict";
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { makeApp, createStudent, createAdmin, login, request } = require("./helpers");
const { hashPassword, checkPassword } = require("../src/lib/passwords");

describe("passwords", () => {
  test("hash and verify (Werkzeug-compatible scrypt format)", () => {
    const h = hashPassword("Secret123");
    assert.match(h, /^scrypt:32768:8:1\$/);
    assert.equal(checkPassword(h, "Secret123"), true);
    assert.equal(checkPassword(h, "wrong"), false);
  });
  test("verifies hashes created by the previous Python version", () => {
    // generated with werkzeug.security.generate_password_hash("Passw0rd!", method="pbkdf2:sha256:1000")
    const crypto = require("crypto");
    const salt = "abcdefghijklmnop";
    const hex = crypto.pbkdf2Sync("Passw0rd!", salt, 1000, 32, "sha256").toString("hex");
    assert.equal(checkPassword(`pbkdf2:sha256:1000$${salt}$${hex}`, "Passw0rd!"), true);
  });
});

describe("registration and login", () => {
  let ctx;
  beforeEach(async () => { ctx = await makeApp(); });

  test("register creates a student and logs them in", async () => {
    const agent = request.agent(ctx.app);
    const res = await agent.post("/auth/register").type("form").send({
      full_name: "New Student", email: "New@Example.com", password: "Abcdef12", confirm_password: "Abcdef12", accept_terms: "y",
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, "/profile");
    const user = await ctx.models.User.findOne({ where: { email: "new@example.com" } });
    assert.ok(user);
    assert.equal(user.role, "student");
    assert.notEqual(user.password_hash, "Abcdef12");
    const page = await agent.get("/profile");
    assert.equal(page.status, 200);
    assert.match(page.text, /Welcome to CareerAI!/);
  });

  test("register validates input and rejects duplicate email", async () => {
    await createStudent(ctx.models);
    const weak = await request(ctx.app).post("/auth/register").type("form").send({
      full_name: "X", email: "bad", password: "short", confirm_password: "nope",
    });
    assert.equal(weak.status, 200);
    assert.match(weak.text, /Invalid email address/);
    assert.match(weak.text, /at least 8 characters/);
    assert.match(weak.text, /Passwords must match/);
    assert.match(weak.text, /You must accept to continue/);
    const dup = await request(ctx.app).post("/auth/register").type("form").send({
      full_name: "Again", email: "student@example.com", password: "Abcdef12", confirm_password: "Abcdef12", accept_terms: "y",
    });
    assert.match(dup.text, /already exists/);
  });

  test("login, wrong password and logout", async () => {
    await createStudent(ctx.models);
    const bad = await request(ctx.app).post("/auth/login").type("form").send({ email: "student@example.com", password: "nope" });
    assert.equal(bad.status, 200);
    assert.match(bad.text, /Invalid email or password/);
    const agent = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await agent.get("/dashboard")).status, 200);
    const out = await agent.post("/auth/logout");
    assert.equal(out.headers.location, "/auth/login");
    const after = await agent.get("/dashboard");
    assert.equal(after.status, 302);
    assert.match(after.headers.location, /^\/auth\/login\?next=%2Fdashboard/);
  });

  test("login throttling after repeated failures", async () => {
    await createStudent(ctx.models);
    for (let i = 0; i < ctx.config.LOGIN_MAX_ATTEMPTS; i++) {
      await request(ctx.app).post("/auth/login").type("form").send({ email: "student@example.com", password: "nope" });
    }
    const locked = await request(ctx.app).post("/auth/login").type("form").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(locked.status, 429);
    assert.match(locked.text, /Too many failed login attempts/);
  });

  test("next parameter only allows local paths", async () => {
    await createStudent(ctx.models);
    const ok = await request(ctx.app).post("/auth/login?next=/jobs/").type("form").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(ok.headers.location, "/jobs/");
    for (const evil of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
      const r = await request(ctx.app).post(`/auth/login?next=${encodeURIComponent(evil)}`).type("form").send({ email: "student@example.com", password: "Passw0rd!" });
      assert.equal(r.headers.location, "/dashboard");
    }
  });

  test("deactivated accounts cannot log in and are signed out", async () => {
    const user = await createStudent(ctx.models);
    const agent = await login(ctx.app, "student@example.com", "Passw0rd!");
    user.is_active_account = false;
    await user.save();
    assert.equal((await agent.get("/dashboard")).status, 302);
    const r = await request(ctx.app).post("/auth/login").type("form").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.match(r.text, /deactivated/);
  });

  test("changing the password signs out other sessions", async () => {
    await createStudent(ctx.models);
    const a = await login(ctx.app, "student@example.com", "Passw0rd!");
    const b = await login(ctx.app, "student@example.com", "Passw0rd!");
    const r = await a.post("/profile").type("form").send({ "pw-current_password": "Passw0rd!", "pw-new_password": "NewPass99", "pw-confirm_password": "NewPass99", "pw-submit": "1" });
    assert.equal(r.status, 302);
    assert.equal((await a.get("/profile")).status, 200);
    assert.equal((await b.get("/profile")).status, 302);
  });

  test("admins are sent to the admin dashboard", async () => {
    await createAdmin(ctx.db);
    const r = await request(ctx.app).post("/auth/login").type("form").send({ email: "admin@example.com", password: "Adm1nPass!" });
    assert.equal(r.headers.location, "/admin/");
  });
});
