"use strict";
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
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
    await ctx.agent.post("/profile/skills").type("form").send({ "skill-name": name, "skill-proficiency": "intermediate" });
  }
}

describe("profile and skills", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("update profile", async () => {
    const r = await ctx.agent.post("/profile").type("form").send({
      "profile-full_name": "  Sara S  ", "profile-headline": "CS student", "profile-graduation_year": "2026",
      "profile-linkedin_url": "https://linkedin.com/in/sara", "profile-submit": "Save",
    });
    assert.equal(r.status, 302);
    await ctx.user.reload();
    assert.equal(ctx.user.full_name, "Sara S");
    assert.equal(ctx.user.graduation_year, 2026);
    const bad = await ctx.agent.post("/profile").type("form").send({ "profile-full_name": "Sara", "profile-graduation_year": "1900", "profile-linkedin_url": "nope", "profile-submit": "Save" });
    assert.equal(bad.status, 200);
    assert.match(bad.text, /Number must be between 1970 and 2040/);
    assert.match(bad.text, /Invalid URL/);
  });

  test("add, update and remove skills", async () => {
    await addSkills(ctx, ["python", "Brand New Skill"]);
    const us = await ctx.models.UserSkill.findAll({ where: { user_id: ctx.user.id }, include: ["skill"] });
    assert.deepEqual(us.map((u) => u.skill.name).sort(), ["Brand New Skill", "Python"]);  // matched the catalogue's "Python"
    await ctx.agent.post("/profile/skills").type("form").send({ "skill-name": "Python", "skill-proficiency": "advanced" });
    const py = await ctx.models.UserSkill.findOne({ where: { user_id: ctx.user.id, skill_id: us.find((u) => u.skill.name === "Python").skill_id } });
    assert.equal(py.proficiency, "advanced");
    const del = await ctx.agent.post(`/profile/skills/${py.id}/delete`);
    assert.equal(del.status, 302);
    assert.equal(await ctx.models.UserSkill.count({ where: { user_id: ctx.user.id } }), 1);
  });
});

describe("resume analyzer", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("upload a PDF, analyse it, import skills, download and delete", async () => {
    const r = await ctx.agent.post("/resume/").field("target_role", "Python Developer").attach("resume", await samplePdf(), "my cv.pdf");
    assert.equal(r.status, 302, r.text);
    const resume = await ctx.models.Resume.findOne({ where: { user_id: ctx.user.id } });
    assert.equal(resume.original_filename, "my_cv.pdf");
    assert.match(resume.extracted_text, /Flask web app/);
    assert.equal(r.headers.location, `/resume/${resume.id}`);
    const page = await ctx.agent.get(r.headers.location);
    assert.equal(page.status, 200);
    assert.match(page.text, /A good resume\./);
    assert.match(page.text, /Your resume has been analysed/);

    await ctx.agent.post(`/resume/${resume.id}/import-skills`);
    assert.equal(await ctx.models.UserSkill.count({ where: { user_id: ctx.user.id } }), 3);

    const dl = await ctx.agent.get(`/resume/${resume.id}/download`);
    assert.equal(dl.status, 200);
    assert.match(dl.headers["content-disposition"], /attachment; filename="?my_cv.pdf"?/);

    const stored = resume.stored_filename;
    await ctx.agent.post(`/resume/${resume.id}/delete`);
    assert.equal(await ctx.models.Resume.count(), 0);
    assert.equal(fs.existsSync(require("path").join(ctx.config.UPLOAD_FOLDER, stored)), false);
  });

  test("DOCX resumes are read too", async () => {
    const docx = fs.readFileSync(require("path").join(__dirname, "fixtures", "sample.docx"));
    const r = await ctx.agent.post("/resume/").attach("resume", docx, "cv.docx");
    assert.equal(r.status, 302);
    const resume = await ctx.models.Resume.findOne();
    assert.equal(resume.file_type, "docx");
    assert.match(resume.extracted_text, /Flask web application/);
  });

  test("rejects wrong types and fake PDFs", async () => {
    const txt = await ctx.agent.post("/resume/").attach("resume", Buffer.from("hello"), "cv.txt");
    assert.equal(txt.status, 302);
    assert.match((await ctx.agent.get("/resume/")).text, /Only PDF and DOCX files are allowed/);
    await ctx.agent.post("/resume/").attach("resume", Buffer.from("not a pdf at all"), "cv.pdf");
    assert.match((await ctx.agent.get("/resume/")).text, /not a valid PDF/);
    assert.equal(await ctx.models.Resume.count(), 0);
  });

  test("files over 5 MB are refused with 413", async () => {
    const big = Buffer.concat([Buffer.from("%PDF"), Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const r = await ctx.agent.post("/resume/").attach("resume", big, "big.pdf");
    assert.equal(r.status, 413);
  });

  test("AI failure is reported, never faked", async () => {
    ctx.app.locals.fakeAi.fail = new AIServiceError("The AI service is temporarily unavailable.", true);
    const r = await ctx.agent.post("/resume/").attach("resume", await samplePdf(), "cv.pdf");
    const page = await ctx.agent.get(r.headers.location);
    assert.match(page.text, /AI analysis failed: The AI service is temporarily unavailable/);
    assert.equal(await ctx.models.ResumeAnalysis.count(), 0);
  });
});

describe("mock interview", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("full interview: questions, evaluations, report", async () => {
    const start = await ctx.agent.post("/interview/").type("form").send({ job_role: "Python Developer", difficulty: "Easy", total_questions: "3" });
    assert.equal(start.status, 302);
    const interview = await ctx.models.Interview.findOne();
    assert.equal(start.headers.location, `/interview/${interview.id}/chat`);
    const chat = await ctx.agent.get(start.headers.location);
    assert.equal(chat.status, 200);
    assert.match(chat.text, /Tell me about a Python project/);

    let qid = (await ctx.models.InterviewQuestion.findOne({ where: { interview_id: interview.id } })).id;
    for (let n = 1; n <= 3; n++) {
      const r = await ctx.agent.post(`/interview/${interview.id}/answer`).send({ question_id: qid, answer: `Answer number ${n} with detail.` });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.ok, true);
      assert.equal(r.body.evaluation.score, Math.round(80 * 0.30 + 90 * 0.25 + 60 * 0.20 + 70 * 0.15 + 75 * 0.10));
      assert.equal(r.body.completed, n === 3);
      if (n < 3) qid = r.body.next_question.id;
    }
    await interview.reload();
    assert.equal(interview.status, "completed");
    assert.equal(interview.summary, "Solid answers overall.");
    const res = await ctx.agent.get(`/interview/${interview.id}/results`);
    assert.equal(res.status, 200);
    assert.match(res.text, /Solid answers overall/);
  });

  test("answer validation and stale questions", async () => {
    await ctx.agent.post("/interview/").type("form").send({ job_role: "Data Analyst", difficulty: "Medium", total_questions: "3" });
    const interview = await ctx.models.Interview.findOne();
    const q = await ctx.models.InterviewQuestion.findOne();
    const empty = await ctx.agent.post(`/interview/${interview.id}/answer`).send({ question_id: q.id, answer: " " });
    assert.equal(empty.status, 400);
    const stale = await ctx.agent.post(`/interview/${interview.id}/answer`).send({ question_id: q.id + 99, answer: "Something" });
    assert.equal(stale.status, 409);
    const long = await ctx.agent.post(`/interview/${interview.id}/answer`).send({ question_id: q.id, answer: "x".repeat(3001) });
    assert.equal(long.status, 400);
  });

  test("finish early keeps only answered questions", async () => {
    await ctx.agent.post("/interview/").type("form").send({ job_role: "QA Engineer", difficulty: "Hard", total_questions: "5" });
    const interview = await ctx.models.Interview.findOne();
    const early = await ctx.agent.post(`/interview/${interview.id}/finalize`);
    assert.equal(early.headers.location, `/interview/${interview.id}/chat`);
    const q = await ctx.models.InterviewQuestion.findOne();
    await ctx.agent.post(`/interview/${interview.id}/answer`).send({ question_id: q.id, answer: "My answer here." });
    await ctx.agent.post(`/interview/${interview.id}/finalize`);
    await interview.reload();
    assert.equal(interview.status, "completed");
    assert.equal(interview.total_questions, 1);
    assert.equal(await ctx.models.InterviewQuestion.count(), 1);
  });
});

describe("career guidance and roadmaps", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("career recommendations are stored and shown", async () => {
    await addSkills(ctx, ["Python", "SQL"]);
    const r = await ctx.agent.post("/career/").type("form").send({
      education_level: "Bachelor's", field_of_study: "Computer Science", interests: "Backend development",
    });
    assert.equal(r.status, 302);
    const page = await ctx.agent.get("/career/");
    assert.match(page.text, /Backend Developer/);
    const rec = await ctx.models.CareerRecommendation.findOne();
    assert.deepEqual(rec.required_skills, ["Python", "SQL", "Docker"]);
    assert.equal((await ctx.agent.get("/dashboard")).status, 200);
  });

  test("roadmap generation, progress toggle and delete", async () => {
    const r = await ctx.agent.post("/career/roadmaps").type("form").send({ target_role: "Backend Developer", missing_skills: "Git, REST APIs", hours_per_week: "10" });
    assert.equal(r.status, 302);
    const roadmap = await ctx.models.LearningRoadmap.findOne({ include: ["items"] });
    assert.equal(roadmap.total_weeks, 5);
    assert.equal(roadmap.items.length, 2);
    const gitItem = roadmap.items.find((i) => i.skill_name === "Git");
    assert.ok(gitItem.resources.some((x) => x.verified), "catalogue resources are attached");
    const t = await ctx.agent.post(`/career/roadmaps/items/${gitItem.id}/toggle`).set("Accept", "application/json");
    assert.deepEqual(t.body, { ok: true, completed: true, progress: 50 });
    assert.equal((await ctx.agent.get(r.headers.location)).status, 200);
    await ctx.agent.post(`/career/roadmaps/${roadmap.id}/delete`);
    assert.equal(await ctx.models.RoadmapItem.count(), 0);
  });
});

describe("jobs and skill gap", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("job list ranks by match, filters and shows the skill gap", async () => {
    await addSkills(ctx, ["Python", "Flask", "SQL", "Git", "REST APIs"]);
    const list = await ctx.agent.get("/jobs/");
    assert.equal(list.status, 200);
    assert.match(list.text, /Junior Python Developer/);
    const filtered = await ctx.agent.get("/jobs/?q=frontend");
    assert.doesNotMatch(filtered.text, /Junior Python Developer/);
    assert.match(filtered.text, /Frontend Web Developer/);
    const job = await ctx.models.Job.findOne({ where: { title: "Junior Python Developer" } });
    const detail = await ctx.agent.get(`/jobs/${job.id}`);
    assert.equal(detail.status, 200);
    const gap = await ctx.agent.get(`/jobs/skill-gap?job_id=${job.id}`);
    assert.equal(gap.status, 200);
    assert.match(gap.text, /Docker/);
  });

  test("hidden jobs return 404", async () => {
    const job = await ctx.models.Job.findOne();
    job.is_active = false;
    await job.save();
    assert.equal((await ctx.agent.get(`/jobs/${job.id}`)).status, 404);
  });
});

describe("resume builder", () => {
  let ctx;
  beforeEach(async () => { ctx = await studentCtx(); });

  test("create, save, AI assist, PDF, duplicate, analyse, delete", async () => {
    await addSkills(ctx, ["Python"]);
    const created = await ctx.agent.post("/builder/new").type("form").send({ template: "modern", title: "My CV", prefill: "y" });
    assert.equal(created.status, 302);
    const resume = await ctx.models.GeneratedResume.findOne();
    assert.equal((await ctx.agent.get(created.headers.location)).status, 200);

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
    const saved = await ctx.agent.post(`/builder/${resume.id}/save`).send(payload);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.ok, true);
    const bad = await ctx.agent.post(`/builder/${resume.id}/save`).send({ ...payload, personal: { ...payload.personal, full_name: "" } });
    assert.equal(bad.status, 400);

    const imp = await ctx.agent.post(`/builder/${resume.id}/ai/improve`).send({ field: "summary", mode: "improve", text: "I build web apps with Python." });
    assert.equal(imp.body.ok, true);
    assert.deepEqual(imp.body.new_numbers, ["50"]);
    const sk = await ctx.agent.post(`/builder/${resume.id}/ai/skills`).send({});
    assert.equal(sk.body.ok, true);
    assert.equal(sk.body.skills[0].name, "Teamwork");

    const pdf = await ctx.agent.post(`/builder/${resume.id}/pdf`).type("form").send({ download: "1" });
    assert.equal(pdf.headers.location, `/builder/${resume.id}/download`);
    const dl = await ctx.agent.get(pdf.headers.location).buffer(true);
    assert.equal(dl.status, 200);
    assert.equal(dl.headers["content-type"], "application/pdf");
    assert.match(dl.headers["content-disposition"], /Sara_Student_Resume\.pdf/);

    await ctx.agent.post(`/builder/${resume.id}/duplicate`);
    assert.equal(await ctx.models.GeneratedResume.count(), 2);

    const an = await ctx.agent.post(`/builder/${resume.id}/analyze`);
    assert.equal(an.status, 302);
    assert.match(an.headers.location, /^\/resume\/\d+$/);
    assert.equal(await ctx.models.ResumeAnalysis.count(), 1);
    assert.equal((await ctx.agent.get(`/builder/${resume.id}/edit`)).status, 200);

    await ctx.agent.post(`/builder/${resume.id}/delete`);
    assert.equal(await ctx.models.GeneratedResume.count(), 1);
    assert.equal((await ctx.agent.get("/builder/")).status, 200);
  });
});

describe("resume builder prefill", () => {
  test("a prefilled resume saves straight away, even with a half-filled profile", async () => {
    const ctx = await makeApp();
    await createStudent(ctx.models, { email: "half@example.com", field_of_study: "Computer Science", education_level: "Bachelor's" });
    const agent = await login(ctx.app, "half@example.com", "Passw0rd!");
    await agent.post("/profile/skills").type("form").send({ "skill-name": "Python", "skill-proficiency": "advanced" });
    await agent.post("/builder/new").type("form").send({ template: "modern", title: "", prefill: "y" });
    const g = await ctx.models.GeneratedResume.findOne();
    const page = await agent.get(`/builder/${g.id}/edit`);
    const state = JSON.parse(page.text.match(/id="builderData">([\s\S]*?)<\/script>/)[1]).resume;
    assert.deepEqual(state.education, [], "no incomplete education entry is invented");
    assert.equal(state.skills[0].name, "Python");
    const r = await agent.post(`/builder/${g.id}/save`).send(state);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });
});

describe("ownership", () => {
  test("students cannot see each other's records", async () => {
    const ctx = await studentCtx();
    await ctx.agent.post("/resume/").attach("resume", await samplePdf(), "cv.pdf");
    await ctx.agent.post("/interview/").type("form").send({ job_role: "Python Developer", difficulty: "Easy", total_questions: "3" });
    await ctx.agent.post("/builder/new").type("form").send({ template: "modern", title: "Mine" });
    await createStudent(ctx.models, { email: "other@example.com" });
    const other = await login(ctx.app, "other@example.com", "Passw0rd!");
    const resume = await ctx.models.Resume.findOne();
    const interview = await ctx.models.Interview.findOne();
    const built = await ctx.models.GeneratedResume.findOne();
    for (const url of [`/resume/${resume.id}`, `/resume/${resume.id}/download`, `/interview/${interview.id}/chat`,
      `/interview/${interview.id}/results`, `/builder/${built.id}/edit`]) {
      assert.equal((await other.get(url)).status, 404, url);
    }
    assert.equal((await other.post(`/resume/${resume.id}/delete`)).status, 404);
    assert.equal(await ctx.models.Resume.count(), 1);
    assert.equal((await request(ctx.app).get(`/resume/${resume.id}`)).status, 302);
  });
});
