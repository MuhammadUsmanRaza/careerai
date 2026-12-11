# CareerAI — University Presentation Outline

**Suggested length:** 14–17 minutes + 5 minutes Q&A · **Slides:** 15

---

### Slide 1 — Title
* CareerAI: AI-Powered Career Guidance, Resume Analysis & Mock Interview Platform
* Course: Web Technologies · student name(s), roll number(s), supervisor, date

### Slide 2 — The problem
* Students don't know how strong their resume is
* Few chances to practise interviews and get honest feedback
* Unclear which careers and skills to pursue
* *Speaker note:* ask the audience how many have practised an interview with feedback.

### Slide 3 — Our solution
* One platform: Resume Analyzer · Mock Interview · Career Guidance · Job Matching · Skill Gap · Roadmaps
* AI by OpenAI or Google Gemini (switchable in settings), with all results saved to a personal dashboard

### Slide 4 — Technology stack
* Frontend: React 19 single-page app (React Router, Vite), Bootstrap 5, Bootstrap Icons, Chart.js
* Backend: Node.js, Express 5 REST API (JSON only, route modules), cookie sessions with CSRF protection
* Database: MySQL with the Sequelize ORM and mysql2 driver
* AI: OpenAI (`openai` SDK) or Google Gemini (`google-genai` SDK), chosen with one setting
* Testing: Node test runner + Supertest (automated tests), axe-core accessibility scans in Chrome

### Slide 5 — System architecture
* Show the architecture diagram (docs §2): React frontend → `/api` JSON → Express route modules → Services → MySQL / AI provider (OpenAI or Gemini)
* Point out: **true client-server separation** (the frontend and backend are separate npm packages that talk only over the REST API)
* Point out: **all AI calls go through one service**, and the API key never reaches the browser

### Slide 6 — Database design
* Show the ER diagram (docs §5): 17 tables
* Highlight: foreign keys with cascade delete, unique constraints, JSON columns for AI results

### Slide 7 — Use cases and data flow
* Use case diagram: Student vs Administrator vs AI service
* Level-1 DFD: how a resume becomes an analysis

### Slide 8 — LIVE DEMO part 1: student journey (≈4 min)
1. Register → complete profile → add skills
2. Upload resume → walk through score, missing skills → *Add skills to profile*
3. Dashboard updates with charts and recommended jobs

### Slide 9 — LIVE DEMO part 2: mock interview, the key feature (≈4 min)
1. Role "Python Developer", Medium, 3 questions
2. Answer one question well and one poorly, and compare the feedback
3. Show the results page: overall score, criteria radar, study topics, Q&A review

### Slide 9b — LIVE DEMO part 3: AI Resume Builder (≈2 min)
1. Pick the *Creative* template → type a summary → show the live preview updating
2. Click *Improve wording*, explain the Accept/Discard review step and the "new numbers" warning
3. Switch to the *ATS-friendly* template → *Download PDF* → open the PDF
4. *Analyse with AI* → the analysis links back to the editor with the suggestions
* *Speaker note:* stress that the AI never invents degrees, jobs or numbers.

### Slide 10 — How scoring works (transparency)
* Per answer: the AI rates 5 criteria from 0 to 100
* CareerAI computes `0.30 technical + 0.25 relevance + 0.20 problem solving + 0.15 communication + 0.10 confidence`
* Overall = average of answer scores, reproducible from the database
* Honest limit: text only, with no voice, video or facial analysis

### Slide 11 — Job matching and roadmaps
* Match % = weighted skills you have ÷ all weighted skills (required = 2, preferred = 1)
* Skill gap → one click → AI roadmap (beginner/intermediate/advanced) → tick progress
* Sample job listings are clearly labelled, and resource links are verified or are web searches (never invented URLs)

### Slide 12 — Security
* Hashed passwords, CSRF tokens, ORM (no SQL injection), role decorators, ownership checks
* Upload validation: extension + magic bytes + 5 MB limit + random filenames
* Secrets in `.env`; AI errors handled gracefully, with no fake results
* Login lock after 5 failed attempts; a Content-Security-Policy blocks injected scripts; changing the password
  signs out every other device

### Slide 13 — Testing and quality
* 68 automated API tests, all passing: auth, uploads, AI pipeline, interview flow, matching, admin, ownership,
  resume builder, CSRF and security headers; plus a headless-Chrome walk-through of every React page
* Premium dark "Obsidian" design: WCAG AA contrast, keyboard focus on every control, 0 axe-core violations
* Works offline: Bootstrap, icons, charts and fonts are bundled, so only the AI features need internet
* Admin dashboard demo (≈1 min): statistics, job management, skill categories

### Slide 14 — Conclusion and future work
* Achieved: all 9 modules plus the AI Resume Builder, working end to end with real AI and real persistence
* Future: live job API, voice answers via speech-to-text, email verification, PDF export of interview reports
* Thank you · Questions

---

## Demo preparation checklist
* [ ] MySQL running; `npm install` and `npm run init-db` done; admin created
* [ ] `npm run build` then `npm start` (one server on port 5000), or `npm run dev` and open http://localhost:5173
* [ ] `AI_PROVIDER=openai` and a valid `OPENAI_API_KEY` in `.env`; test one AI call before the presentation
* [ ] Do not use the Gemini free tier for the demo: it allows only about 20 requests per day
* [ ] A sample resume PDF ready on the desktop
* [ ] Two browser profiles: one logged in as a student, one as admin
* [ ] Mobile hotspot as backup internet: pages work offline, but the AI features need a connection
* [ ] Backup: screenshots of the AI results in case the internet fails during the demo

## Likely examiner questions (with short answers)
| Question | Answer |
|----------|--------|
| What if the AI service is down? | The service raises a friendly error, nothing fake is saved, and the user retries. Tested in `test_ai_failure_*`. |
| How do you stop users seeing each other's data? | Every query on user-owned data checks `user_id == current_user.id`; other users' records return 404 (tested). |
| Why JSON columns? | AI lists (strengths, skills) vary in length. JSON keeps them structured while scores stay in typed integer columns. |
| How is the API key protected? | It is read from `.env` on the server only; the React app talks to the Node.js API, never to the AI provider. |
| Why separate the frontend and backend? | The API can be tested on its own (Supertest), reused by another client such as a mobile app, and the React UI updates pages without full reloads. The server still enforces every rule; the frontend guards only improve the experience. |
| Are the jobs real? | They are labelled demo listings; the button opens a real job-board search. Admins can add real listings. |
| How do you stop the resume AI from making things up? | Prompts forbid new facts, suggestions need the user's approval, numbers the user did not write are flagged, and skill suggestions must cite evidence from the resume. |
| Why PDFKit for PDFs? | Pure JavaScript with no system dependencies; text wraps and new pages are added automatically, so nothing overflows. |
| Why support two AI providers? | The free Gemini tier allows only about 20 requests a day, so the paid OpenAI API is used for the demo. Both go through one service with the same prompts and validation, so switching is one setting. |
| Why compute the score yourselves instead of asking the AI? | It makes the score transparent, consistent and reproducible from stored data. |
