"use strict";
/** Shared test setup: an app on in-memory SQLite with seed data, plus logged-in agents. */
const request = require("supertest");
const { buildConfig } = require("../src/config");
const { createApp } = require("../src/app");
const { seedDemoData, createAdminAccount } = require("../src/seed");
const ai = require("../src/services/ai");
const { createFakeOpenAI } = require("./fakeAi");

/** Fresh app + in-memory database. The AI provider is a local fake (app.locals.fakeAi). */
async function makeApp(overrides = {}) {
  const config = { ...buildConfig("test"), AI_PROVIDER: "openai", OPENAI_API_KEY: "test-key", ...overrides };
  const app = createApp(config);
  const fake = createFakeOpenAI();
  ai.overrides.openai = fake;
  ai.resetRateLimits();
  app.locals.fakeAi = fake;
  const db = app.locals.db;
  await db.sequelize.sync();
  await seedDemoData(db);
  return { app, db, models: db.models, config };
}

async function createStudent(models, { email = "student@example.com", password = "Passw0rd!", name = "Sara Student", ...extra } = {}) {
  const user = models.User.build({ full_name: name, email, role: "student", ...extra });
  user.set_password(password);
  await user.save();
  return user;
}

async function createAdmin(db, email = "admin@example.com", password = "Adm1nPass!") {
  await createAdminAccount(db, email, password, "Site Admin");
  return db.models.User.findOne({ where: { email } });
}

/** A supertest agent (keeps cookies) that is logged in as `email`. */
async function login(app, email, password) {
  const agent = request.agent(app);
  const res = await agent.post("/auth/login").type("form").send({ email, password });
  if (res.status !== 302) throw new Error(`login failed (${res.status}) ${res.text.slice(0, 300)}`);
  return agent;
}

/** A small real PDF containing `text` (for upload tests). */
function samplePdf(text = "Sara Student. Python developer. Built a Flask web app with SQL and Git. Education: BS Computer Science.") {
  const PDFDocument = require("pdfkit");
  return new Promise((resolve) => {
    const doc = new PDFDocument();
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.text(text);
    doc.end();
  });
}

/** Pull the CSRF token out of a rendered page. */
const csrfFrom = (html) => (html.match(/name="csrf_token" type="hidden" value="([^"]+)"/) || html.match(/name="csrf-token" content="([^"]+)"/) || [])[1];

module.exports = { samplePdf, csrfFrom, makeApp, createStudent, createAdmin, login, request };
