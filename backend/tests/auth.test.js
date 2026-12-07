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

  test("GET /api/auth/me reports the session state", async () => {
    const anon = await request(ctx.app).get("/api/auth/me");
    assert.equal(anon.status, 200);
    assert.equal(anon.body.user, null);
    assert.ok(anon.body.csrf_token);
    assert.ok(Array.isArray(anon.body.app.education_levels));
  });

  test("register creates a student and logs them in", async () => {
    const agent = request.agent(ctx.app);
    const res = await agent.post("/api/auth/register").send({
      full_name: "New Student", email: "New@Example.com", password: "Abcdef12", confirm_password: "Abcdef12", accept_terms: true,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.message, /Welcome to CareerAI!/);
    assert.equal(res.body.user.email, "new@example.com");
    const user = await ctx.models.User.findOne({ where: { email: "new@example.com" } });
    assert.ok(user);
    assert.equal(user.role, "student");
    assert.notEqual(user.password_hash, "Abcdef12");
    const me = await agent.get("/api/auth/me");
    assert.equal(me.body.user.full_name, "New Student");
    assert.equal((await agent.get("/api/profile")).status, 200);
  });

  test("register validates input and rejects duplicate email", async () => {
    await createStudent(ctx.models);
    const weak = await request(ctx.app).post("/api/auth/register").send({
      full_name: "X", email: "bad", password: "short", confirm_password: "nope",
    });
    assert.equal(weak.status, 422);
    const errors = JSON.stringify(weak.body.errors);
    assert.match(errors, /Invalid email address/);
    assert.match(errors, /at least 8 characters/);
    assert.match(errors, /Passwords must match/);
    assert.match(errors, /You must accept to continue/);
    const dup = await request(ctx.app).post("/api/auth/register").send({
      full_name: "Again", email: "student@example.com", password: "Abcdef12", confirm_password: "Abcdef12", accept_terms: true,
    });
    assert.equal(dup.status, 422);
    assert.match(dup.body.errors.email[0], /already exists/);
  });

  test("login, wrong password and logout", async () => {
    await createStudent(ctx.models);
    const bad = await request(ctx.app).post("/api/auth/login").send({ email: "student@example.com", password: "nope" });
    assert.equal(bad.status, 401);
    assert.match(bad.body.error, /Invalid email or password/);
    const agent = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await agent.get("/api/dashboard")).status, 200);
    const out = await agent.post("/api/auth/logout");
    assert.equal(out.status, 200);
    assert.equal(out.body.user, null);
    const after = await agent.get("/api/dashboard");
    assert.equal(after.status, 401);
    assert.equal(after.body.ok, false);
  });

  test("login throttling after repeated failures", async () => {
    await createStudent(ctx.models);
    for (let i = 0; i < ctx.config.LOGIN_MAX_ATTEMPTS; i++) {
      await request(ctx.app).post("/api/auth/login").send({ email: "student@example.com", password: "nope" });
    }
    const locked = await request(ctx.app).post("/api/auth/login").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(locked.status, 429);
    assert.match(locked.body.error, /Too many failed login attempts/);
  });

  test("deactivated accounts cannot log in and are signed out", async () => {
    const user = await createStudent(ctx.models);
    const agent = await login(ctx.app, "student@example.com", "Passw0rd!");
    user.is_active_account = false;
    await user.save();
    assert.equal((await agent.get("/api/dashboard")).status, 401);
    const r = await request(ctx.app).post("/api/auth/login").send({ email: "student@example.com", password: "Passw0rd!" });
    assert.equal(r.status, 403);
    assert.match(r.body.error, /deactivated/);
  });

  test("changing the password signs out other sessions", async () => {
    await createStudent(ctx.models);
    const a = await login(ctx.app, "student@example.com", "Passw0rd!");
    const b = await login(ctx.app, "student@example.com", "Passw0rd!");
    const wrong = await a.post("/api/profile/password").send({ current_password: "nope", new_password: "NewPass99", confirm_password: "NewPass99" });
    assert.equal(wrong.status, 422);
    assert.ok(wrong.body.errors.current_password);
    const r = await a.post("/api/profile/password").send({ current_password: "Passw0rd!", new_password: "NewPass99", confirm_password: "NewPass99" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await a.get("/api/profile")).status, 200);
    assert.equal((await b.get("/api/profile")).status, 401);
  });

  test("the session reports admins so the app can route them to /admin", async () => {
    await createAdmin(ctx.db);
    const r = await request(ctx.app).post("/api/auth/login").send({ email: "admin@example.com", password: "Adm1nPass!" });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.is_admin, true);
  });

  test("a logged-in user cannot log in or register again", async () => {
    await createStudent(ctx.models);
    const agent = await login(ctx.app, "student@example.com", "Passw0rd!");
    assert.equal((await agent.post("/api/auth/login").send({ email: "student@example.com", password: "Passw0rd!" })).status, 409);
  });
});
