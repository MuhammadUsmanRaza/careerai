"use strict";
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { makeApp, createStudent, login, samplePdf, request } = require("./helpers");
const { AIServiceError } = require("../src/services/ai");

async function studentCtx() {
  const ctx = await makeApp();
  ctx.user = await createStudent(ctx.models);
  ctx.agent = await login(ctx.app, "student@example.com", "Passw0rd!");
  return ctx;
}

async function addSkills(ctx, names) {
  for (const name of names) {
    const r = await ctx.agent.post("/api/profile/skills").send({ name, proficiency: "intermediate" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
}

describe("dashboard, profile and skills", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("dashboard summary", async () => {
    const r = await ctx.agent.get("/api/dashboard");
    assert.equal(r.status, 200);
    assert.equal(typeof r.body.completion, "number");
    assert.ok(Array.isArray(r.body.activities));
  });

  test("update profile", async () => {
    const r = await ctx.agent.put("/api/profile").send({
      full_name: "  Sara S  ", headline: "CS student", graduation_year: "2026", linkedin_url: "https://linkedin.com/in/sara",
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.profile.full_name, "Sara S");
    await ctx.user.reload();
    assert.equal(ctx.user.full_name, "Sara S");
    assert.equal(ctx.user.graduation_year, 2026);
    const bad = await ctx.agent.put("/api/profile").send({ full_name: "Sara", graduation_year: "1900", linkedin_url: "nope" });
    assert.equal(bad.status, 422);
    assert.match(bad.body.errors.graduation_year[0], /Number must be between 1970 and 2040/);
    assert.match(bad.body.errors.linkedin_url[0], /Invalid URL/);
  });

  test("add, update and remove skills", async () => {
    await addSkills(ctx, ["python", "Brand New Skill"]);
    const us = await ctx.models.UserSkill.findAll({ where: { user_id: ctx.user.id }, include: ["skill"] });
    assert.deepEqual(us.map((u) => u.skill.name).sort(), ["Brand New Skill", "Python"]);  // matched the catalogue's "Python"
    const up = await ctx.agent.post("/api/profile/skills").send({ name: "Python", proficiency: "advanced" });
    assert.match(up.body.message, /Updated Python/);
    const py = await ctx.models.UserSkill.findOne({ where: { user_id: ctx.user.id, skill_id: us.find((u) => u.skill.name === "Python").skill_id } });
    assert.equal(py.proficiency, "advanced");
    const del = await ctx.agent.delete(`/api/profile/skills/${py.id}`);
    assert.equal(del.status, 200);
    assert.equal(del.body.skills.length, 1);
    assert.equal(await ctx.models.UserSkill.count({ where: { user_id: ctx.user.id } }), 1);
  });
});

describe("resume analyzer", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("upload a PDF, analyse it, import skills, download and delete", async () => {
    const r = await ctx.agent.post("/api/resumes").field("target_role", "Python Developer").attach("resume", await samplePdf(), "my cv.pdf");
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.message, /Your resume has been analysed/);
    const resume = await ctx.models.Resume.findOne({ where: { user_id: ctx.user.id } });
    assert.equal(resume.original_filename, "my_cv.pdf");
    assert.match(resume.extracted_text, /Flask web app/);
    assert.equal(r.body.resume_id, resume.id);
    const page = await ctx.agent.get(`/api/resumes/${resume.id}`);
    assert.equal(page.status, 200);
    assert.equal(page.body.analysis.summary, "A good resume.");
    assert.equal(page.body.resume.extracted_text, undefined, "the raw text is not sent to the browser");

    const imp = await ctx.agent.post(`/api/resumes/${resume.id}/import-skills`);
    assert.equal(imp.status, 200);
    assert.equal(await ctx.models.UserSkill.count({ where: { user_id: ctx.user.id } }), 3);

    const dl = await ctx.agent.get(`/api/resumes/${resume.id}/download`);
    assert.equal(dl.status, 200);
    assert.match(dl.headers["content-disposition"], /attachment; filename="?my_cv.pdf"?/);

    assert.equal((await ctx.agent.get("/api/resumes")).body.resumes.length, 1);
    const stored = resume.stored_filename;
    assert.equal((await ctx.agent.delete(`/api/resumes/${resume.id}`)).status, 200);
    assert.equal(await ctx.models.Resume.count(), 0);
    assert.equal(fs.existsSync(path.join(ctx.config.UPLOAD_FOLDER, stored)), false);
  });

  test("DOCX resumes are read too", async () => {
    const docx = fs.readFileSync(path.join(__dirname, "fixtures", "sample.docx"));
    const r = await ctx.agent.post("/api/resumes").attach("resume", docx, "cv.docx");
    assert.equal(r.status, 201);
    const resume = await ctx.models.Resume.findOne();
    assert.equal(resume.file_type, "docx");
    assert.match(resume.extracted_text, /Flask web application/);
  });

  test("rejects wrong types and fake PDFs", async () => {
    const txt = await ctx.agent.post("/api/resumes").attach("resume", Buffer.from("hello"), "cv.txt");
    assert.equal(txt.status, 422);
    assert.match(txt.body.error, /Only PDF and DOCX files are allowed/);
    const fake = await ctx.agent.post("/api/resumes").attach("resume", Buffer.from("not a pdf at all"), "cv.pdf");
    assert.equal(fake.status, 422);
    assert.match(fake.body.error, /not a valid PDF/);
    assert.equal(await ctx.models.Resume.count(), 0);
  });

  test("files over 5 MB are refused with 413", async () => {
    const big = Buffer.concat([Buffer.from("%PDF"), Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const r = await ctx.agent.post("/api/resumes").attach("resume", big, "big.pdf");
    assert.equal(r.status, 413);
  });

  test("AI failure is reported, never faked", async () => {
    ctx.app.locals.fakeAi.fail = new AIServiceError("The AI service is temporarily unavailable.", true);
    const r = await ctx.agent.post("/api/resumes").attach("resume", await samplePdf(), "cv.pdf");
    assert.equal(r.status, 201);
    assert.match(r.body.warning, /AI analysis failed: The AI service is temporarily unavailable/);
    assert.equal(await ctx.models.ResumeAnalysis.count(), 0);
    const retry = await ctx.agent.post(`/api/resumes/${r.body.resume_id}/analyze`);
    assert.equal(retry.status, 503);
  });
});

describe("mock interview", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("full interview: questions, evaluations, report", async () => {
    const start = await ctx.agent.post("/api/interviews").send({ job_role: "Python Developer", difficulty: "Easy", total_questions: "3" });
    assert.equal(start.status, 201, JSON.stringify(start.body));
    const interview = await ctx.models.Interview.findOne();
    assert.equal(start.body.id, interview.id);
    const chat = await ctx.agent.get(`/api/interviews/${interview.id}`);
    assert.equal(chat.status, 200);
    assert.match(chat.body.interview.questions[0].question_text, /Tell me about a Python project/);

    let qid = chat.body.interview.questions[0].id;
    for (let n = 1; n <= 3; n++) {
      const r = await ctx.agent.post(`/api/interviews/${interview.id}/answer`).send({ question_id: qid, answer: `Answer number ${n} with detail.` });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.ok, true);
      assert.equal(r.body.evaluation.score, Math.round(80 * 0.30 + 90 * 0.25 + 60 * 0.20 + 70 * 0.15 + 75 * 0.10));
      assert.equal(r.body.completed, n === 3);
      if (n < 3) qid = r.body.next_question.id;
    }
    await interview.reload();
    assert.equal(interview.status, "completed");
    assert.equal(interview.summary, "Solid answers overall.");
    const res = await ctx.agent.get(`/api/interviews/${interview.id}`);
    assert.equal(res.body.interview.summary, "Solid answers overall.");
    assert.equal((await ctx.agent.get("/api/interviews")).body.history.length, 1);
  });

  test("answer validation and stale questions", async () => {
    await ctx.agent.post("/api/interviews").send({ job_role: "Data Analyst", difficulty: "Medium", total_questions: "3" });
    const interview = await ctx.models.Interview.findOne();
    const q = await ctx.models.InterviewQuestion.findOne();
    const empty = await ctx.agent.post(`/api/interviews/${interview.id}/answer`).send({ question_id: q.id, answer: " " });
    assert.equal(empty.status, 400);
    const stale = await ctx.agent.post(`/api/interviews/${interview.id}/answer`).send({ question_id: q.id + 99, answer: "Something" });
    assert.equal(stale.status, 409);
    const long = await ctx.agent.post(`/api/interviews/${interview.id}/answer`).send({ question_id: q.id, answer: "x".repeat(3001) });
    assert.equal(long.status, 400);
    const badSetup = await ctx.agent.post("/api/interviews").send({ job_role: "", difficulty: "Impossible", total_questions: "99" });
    assert.equal(badSetup.status, 422);
  });

  test("finish early keeps only answered questions", async () => {
    await ctx.agent.post("/api/interviews").send({ job_role: "QA Engineer", difficulty: "Hard", total_questions: "5" });
    const interview = await ctx.models.Interview.findOne();
    const early = await ctx.agent.post(`/api/interviews/${interview.id}/finalize`);
    assert.equal(early.status, 409);
    const q = await ctx.models.InterviewQuestion.findOne();
    await ctx.agent.post(`/api/interviews/${interview.id}/answer`).send({ question_id: q.id, answer: "My answer here." });
    assert.equal((await ctx.agent.post(`/api/interviews/${interview.id}/finalize`)).status, 200);
    await interview.reload();
    assert.equal(interview.status, "completed");
    assert.equal(interview.total_questions, 1);
    assert.equal(await ctx.models.InterviewQuestion.count(), 1);
    assert.equal((await ctx.agent.delete(`/api/interviews/${interview.id}`)).status, 200);
    assert.equal(await ctx.models.Interview.count(), 0);
  });
});

describe("career guidance and roadmaps", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("career recommendations are stored and returned", async () => {
    await addSkills(ctx, ["Python", "SQL"]);
    const r = await ctx.agent.post("/api/career").send({
      education_level: "Bachelor's", field_of_study: "Computer Science", interests: "Backend development",
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const page = await ctx.agent.get("/api/career");
    assert.equal(page.body.items[0].rec.career_title, "Backend Developer");
    const rec = await ctx.models.CareerRecommendation.findOne();
    assert.deepEqual(rec.required_skills, ["Python", "SQL", "Docker"]);
    assert.equal((await ctx.agent.get("/api/dashboard")).status, 200);
  });

  test("roadmap generation, progress toggle and delete", async () => {
    const r = await ctx.agent.post("/api/roadmaps").send({ target_role: "Backend Developer", missing_skills: "Git, REST APIs", hours_per_week: "10" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const roadmap = await ctx.models.LearningRoadmap.findOne({ include: ["items"] });
    assert.equal(r.body.id, roadmap.id);
    assert.equal(roadmap.total_weeks, 5);
    assert.equal(roadmap.items.length, 2);
    const gitItem = roadmap.items.find((i) => i.skill_name === "Git");
    assert.ok(gitItem.resources.some((x) => x.verified), "catalogue resources are attached");
    const t = await ctx.agent.post(`/api/roadmaps/items/${gitItem.id}/toggle`);
    assert.deepEqual(t.body, { ok: true, completed: true, progress: 50 });
    const view = await ctx.agent.get(`/api/roadmaps/${roadmap.id}`);
    assert.equal(view.body.roadmap.progress, 50);
    assert.equal((await ctx.agent.get("/api/roadmaps")).body.roadmaps.length, 1);
    await ctx.agent.delete(`/api/roadmaps/${roadmap.id}`);
    assert.equal(await ctx.models.RoadmapItem.count(), 0);
  });
});

describe("jobs and skill gap", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("job list ranks by match, filters and shows the skill gap", async () => {
    await addSkills(ctx, ["Python", "Flask", "SQL", "Git", "REST APIs"]);
    const list = await ctx.agent.get("/api/jobs");
    assert.equal(list.status, 200);
    assert.equal(list.body.results[0].job.title, "Junior Python Developer", "best match first");
    const scores = list.body.results.map((x) => x.percent);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    const filtered = await ctx.agent.get("/api/jobs?q=frontend");
    const titles = filtered.body.results.map((x) => x.job.title);
    assert.ok(!titles.includes("Junior Python Developer"));
    assert.ok(titles.includes("Frontend Web Developer"));
    const job = await ctx.models.Job.findOne({ where: { title: "Junior Python Developer" } });
    const detail = await ctx.agent.get(`/api/jobs/${job.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.job.id, job.id);
    const gap = await ctx.agent.get(`/api/jobs/skill-gap?job_id=${job.id}`);
    assert.equal(gap.status, 200);
    assert.ok(gap.body.analysis.learn.some((l) => l.skill === "Docker"));
    const none = await ctx.agent.get("/api/jobs/skill-gap");
    assert.equal(none.body.analysis, null);
  });

  test("hidden jobs return 404", async () => {
    const job = await ctx.models.Job.findOne();
    job.is_active = false;
    await job.save();
    assert.equal((await ctx.agent.get(`/api/jobs/${job.id}`)).status, 404);
  });
});

describe("resume builder", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("create, save, AI assist, PDF, duplicate, analyse, delete", async () => {
    await addSkills(ctx, ["Python"]);
    const created = await ctx.agent.post("/api/builder").send({ template: "modern", title: "My CV", prefill: true });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const resume = await ctx.models.GeneratedResume.findOne();
    assert.equal(created.body.id, resume.id);
    const edit = await ctx.agent.get(`/api/builder/${resume.id}`);
    assert.equal(edit.status, 200);
    assert.ok(edit.body.templates.length >= 1);

    const payload = {
      title: "My CV", target_role: "Python Developer", template: "professional",
      personal: { full_name: "Sara Student", email: "sara@example.com", phone: "", address: "Lahore", linkedin_url: "", portfolio_url: "",
        summary: "Computer science student who builds web applications with Python and Flask." },
      education: [{ degree: "BS", institution: "Example University", field: "Computer Science", start: "2022-09", end: "2026-06", current: false, grade: "" }],
      experience: [{ job_title: "Intern", company: "Example Co", location: "", start: "2025-06", end: "", current: true,
        responsibilities: "Built internal tools in Python.\nWrote SQL reports for the sales team.", achievements: "" }],
      skills: [{ name: "Python", category: "technical", level: "Advanced" }],
      projects: [], certifications: [],
    };
    const saved = await ctx.agent.put(`/api/builder/${resume.id}`).send(payload);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.ok, true);
    const bad = await ctx.agent.put(`/api/builder/${resume.id}`).send({ ...payload, personal: { ...payload.personal, full_name: "" } });
    assert.equal(bad.status, 422);
    assert.ok(Array.isArray(bad.body.errors));

    const imp = await ctx.agent.post(`/api/builder/${resume.id}/ai/improve`).send({ field: "summary", mode: "improve", text: "I build web apps with Python." });
    assert.equal(imp.body.ok, true);
    assert.deepEqual(imp.body.new_numbers, ["50"]);
    const sk = await ctx.agent.post(`/api/builder/${resume.id}/ai/skills`).send({});
    assert.equal(sk.body.ok, true);
    assert.equal(sk.body.skills[0].name, "Teamwork");

    const pdf = await ctx.agent.post(`/api/builder/${resume.id}/pdf`);
    assert.equal(pdf.status, 200, JSON.stringify(pdf.body));
    assert.equal(pdf.body.download_url, `/api/builder/${resume.id}/download`);
    const dl = await ctx.agent.get(pdf.body.download_url).buffer(true);
    assert.equal(dl.status, 200);
    assert.equal(dl.headers["content-type"], "application/pdf");
    assert.match(dl.headers["content-disposition"], /Sara_Student_Resume\.pdf/);

    const dup = await ctx.agent.post(`/api/builder/${resume.id}/duplicate`);
    assert.equal(dup.status, 201);
    assert.equal(await ctx.models.GeneratedResume.count(), 2);

    const an = await ctx.agent.post(`/api/builder/${resume.id}/analyze`);
    assert.equal(an.status, 200, JSON.stringify(an.body));
    assert.equal(typeof an.body.resume_id, "number");
    assert.equal(await ctx.models.ResumeAnalysis.count(), 1);
    const after = await ctx.agent.get(`/api/builder/${resume.id}`);
    assert.equal(after.body.analysis.overall_score, 72);

    assert.equal((await ctx.agent.delete(`/api/builder/${resume.id}`)).status, 200);
    assert.equal(await ctx.models.GeneratedResume.count(), 1);
    assert.equal((await ctx.agent.get("/api/builder")).body.resumes.length, 1);
  });
});

describe("resume builder prefill", () => {
  test("a prefilled resume saves straight away, even with a half-filled profile", async () => {
    const ctx = await makeApp();
    await createStudent(ctx.models, { email: "half@example.com", field_of_study: "Computer Science", education_level: "Bachelor's" });
    const agent = await login(ctx.app, "half@example.com", "Passw0rd!");
    await agent.post("/api/profile/skills").send({ name: "Python", proficiency: "advanced" });
    const created = await agent.post("/api/builder").send({ template: "modern", title: "", prefill: true });
    const state = (await agent.get(`/api/builder/${created.body.id}`)).body.resume;
    assert.deepEqual(state.education, [], "no incomplete education entry is invented");
    assert.equal(state.skills[0].name, "Python");
    const r = await agent.put(`/api/builder/${created.body.id}`).send(state);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });
});

describe("ownership", () => {
  test("students cannot see each other's records", async () => {
    const ctx = await studentCtx();
    await ctx.agent.post("/api/resumes").attach("resume", await samplePdf(), "cv.pdf");
    await ctx.agent.post("/api/interviews").send({ job_role: "Python Developer", difficulty: "Easy", total_questions: "3" });
    await ctx.agent.post("/api/builder").send({ template: "modern", title: "Mine" });
    await ctx.agent.post("/api/roadmaps").send({ target_role: "Backend Developer", missing_skills: "Git", hours_per_week: "10" });
    await createStudent(ctx.models, { email: "other@example.com" });
    const other = await login(ctx.app, "other@example.com", "Passw0rd!");
    const resume = await ctx.models.Resume.findOne();
    const interview = await ctx.models.Interview.findOne();
    const built = await ctx.models.GeneratedResume.findOne();
    const roadmap = await ctx.models.LearningRoadmap.findOne({ include: ["items"] });
    for (const url of [`/api/resumes/${resume.id}`, `/api/resumes/${resume.id}/download`, `/api/interviews/${interview.id}`,
      `/api/builder/${built.id}`, `/api/roadmaps/${roadmap.id}`]) {
      assert.equal((await other.get(url)).status, 404, url);
    }
    assert.equal((await other.delete(`/api/resumes/${resume.id}`)).status, 404);
    assert.equal((await other.put(`/api/builder/${built.id}`).send({})).status, 404);
    assert.equal((await other.post(`/api/roadmaps/items/${roadmap.items[0].id}/toggle`)).status, 404);
    assert.equal(await ctx.models.Resume.count(), 1);
    assert.equal((await request(ctx.app).get(`/api/resumes/${resume.id}`)).status, 401);
  });
});
