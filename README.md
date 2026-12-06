# CareerAI

### AI-Powered Career Guidance, Resume Analysis & Mock Interview Platform

CareerAI is a Node.js (Express) + MySQL web application that helps students and job seekers prepare for employment
using Google Gemini or OpenAI. Students can build professional resumes with an AI writing assistant and download them as PDF,
analyse their resumes, practise interactive mock interviews with
per-answer feedback, receive personalised career recommendations, see transparent skill-based job
matches, analyse skill gaps and follow learning roadmaps with progress tracking. Administrators manage
job listings, skills, students and view platform statistics.

> Web Technologies semester project · Node.js · Express · MySQL · Bootstrap 5 · Chart.js · Google Gemini / OpenAI

---

## Contents
1. [Features](#features)
2. [Technology stack](#technology-stack)
3. [Project structure](#project-structure)
4. [Installation](#installation)
5. [Database setup (MySQL)](#database-setup-mysql)
6. [AI configuration (Gemini or OpenAI)](#ai-configuration-gemini-or-openai)
7. [Running the application](#running-the-application)
8. [Running the tests](#running-the-tests)
9. [Design](#design)
10. [Using CareerAI](#using-careerai)
11. [Security measures](#security-measures)
12. [Honest limitations](#honest-limitations)
13. [Further documentation](#further-documentation)

---

## Features

| # | Module | What it does |
|---|--------|--------------|
| 1 | **Authentication** | Registration, login, logout, hashed passwords, sessions, student/admin roles, duplicate-email prevention, account deactivation |
| 2 | **Student dashboard** | Profile completion %, latest resume score, interviews completed, average interview score, recommended jobs and careers, skill suggestions, recent activity, 4 Chart.js charts |
| 3 | **AI Resume Analyzer** | PDF/DOCX upload (type, signature and size validated), text extraction, AI analysis → score /100, six section scores, strengths, weaknesses, missing skills, improvements, recommended roles; import detected skills into profile |
| 4 | **AI Mock Interview** | Choose role + Easy/Medium/Hard + 3/5/8 questions → chat interface; each answer scored on 5 criteria with feedback; next question generated with conversation context; final report (score, strengths, weaknesses, areas to improve, study topics, summary); full history and review |
| 5 | **AI Career Guidance** | Uses education, skills, interests, goal, resume and interview results to recommend careers with reasons, required skills (have/missing), and resources |
| 6 | **Smart Job Recommendations** | Search by title, filter by location and type, transparent weighted match %, missing skills, external links. Sample listings are clearly labelled |
| 7 | **Skill Gap Analyzer** | Compare your skills with any job: existing skills, missing skills, match %, prioritised skills to learn with verified resources |
| 8 | **Learning Roadmap** | AI-generated beginner → intermediate → advanced plan with week estimates and resources; tick off steps to track progress |
| 9 | **Admin dashboard** | Platform statistics with charts, student list/search/detail, activate/deactivate/delete students, resume & interview activity, job CRUD (hide/show/delete), skills & category management |
| 10 | **AI Resume Builder** | Five templates (Modern, Professional, Minimal, Creative, ATS-friendly); 8-step form (personal info, education, experience, skills with proficiency, projects, certifications); live preview that updates as you type; AI writing assistant (improve wording, fix grammar, suggest skills **demonstrated in your own text**, never invented); multi-page PDF download; save, edit, duplicate, delete, re-download; one-click analysis with the Resume Analyzer and feedback shown back in the editor |

## Technology stack

| Layer | Technology |
|-------|------------|
| Frontend | HTML5, CSS3, JavaScript (ES2017), Bootstrap 5.3.3, Bootstrap Icons 1.11.3, Chart.js 4.4.1 |
| Backend | Node.js 20+, Express 5, Nunjucks templates, cookie-session, Multer (uploads) |
| Database | MySQL 8 / MariaDB, Sequelize 6 ORM, mysql2 driver |
| AI | Google Gemini (`@google/genai` SDK) or OpenAI (`openai` SDK), chosen with `AI_PROVIDER` |
| Files | pdf.js (`pdfjs-dist`, PDF text), mammoth (DOCX text), PDFKit (PDF generation) |
| Testing | Node's built-in test runner (`node:test`) + Supertest, SQLite in memory |

Exact versions are pinned in [package.json](package.json) and `package-lock.json`.

## Project structure

```
CareerAI/
├── server.js               # entry point (npm start)
├── package.json            # dependencies and npm scripts
├── .env.example            # copy to .env
├── database/
│   └── careerai.sql        # MySQL schema + demo data
├── scripts/
│   └── cli.js              # npm run init-db / seed-db / create-admin
├── src/
│   ├── app.js              # application factory: sessions, CSRF, CSP, routes, error pages
│   ├── config.js           # configuration, reads .env
│   ├── models.js           # 17 Sequelize models (same tables as database/careerai.sql)
│   ├── forms.js            # all forms and their server-side validation rules
│   ├── seed.js / seedData.json   # skills, sample jobs, learning resources, resume templates
│   ├── lib/
│   │   ├── router.js       # named routes + url_for(), login/student/admin guards, ownership check
│   │   ├── session.js      # flash messages, CSRF tokens, login/logout
│   │   ├── forms.js        # small form library (fields, validators, HTML rendering)
│   │   ├── templating.js   # Nunjucks environment and filters
│   │   ├── passwords.js    # scrypt password hashing
│   │   └── http.js         # HTTP errors, safe redirects
│   ├── routes/
│   │   ├── auth.js         # register, login (with throttling), logout
│   │   ├── dashboard.js    # landing page, dashboard, profile & skills
│   │   ├── resume.js       # upload, analyse, results, download, delete
│   │   ├── builder.js      # Resume Builder: templates, editor, AI assistant, PDF, analysis link
│   │   ├── interview.js    # setup, chat, answer API, results, history
│   │   ├── career.js       # career guidance, learning roadmaps
│   │   ├── jobs.js         # job matches, job detail, skill gap analyzer
│   │   └── admin.js        # statistics, students, activity, jobs, skills
│   └── services/
│       ├── ai.js               # ALL AI calls, Gemini or OpenAI (prompts, JSON validation, errors, limits)
│       ├── resumeFiles.js      # upload validation, storage, text extraction
│       ├── builder.js          # builder validation, (de)serialisation, profile prefill
│       ├── pdf.js              # PDFKit generation for the 5 templates
│       └── recommendation.js   # skill matching algorithm, resources
├── views/                  # Nunjucks templates (base.html shared layout)
├── public/                 # css/, js/ (main, interview, charts, builder, motion), images/, vendor/
├── uploads/resumes/        # private resume storage (not web-accessible)
├── uploads/generated/      # private Resume Builder PDFs (not web-accessible)
├── tests/                  # automated tests (node --test)
└── docs/                   # documentation, diagrams, test report, presentation outline
```

## Installation

**Prerequisites:** Node.js 20 or newer (tested on 20.20), MySQL Server 8.0+ or MariaDB, a Google Gemini or OpenAI API key.

```bash
# 1. Get the code and enter the folder
cd CareerAI

# 2. Install dependencies
npm install

# 3. Create your configuration
copy .env.example .env      # Windows
cp .env.example .env        # macOS / Linux
```

Edit `.env` and set at least `SECRET_KEY`, `MYSQL_PASSWORD`, the AI key (`GEMINI_API_KEY` or `OPENAI_API_KEY`), `ADMIN_EMAIL` and
`ADMIN_PASSWORD`. Generate a secret key with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Database setup (MySQL)

Make sure the MySQL server is running and the credentials in `.env` are correct. Choose **one** option:

**Option A — npm script (recommended).** Creates the `careerai_db` database if missing (when the MySQL user is
allowed to), all tables, and demo data. It never changes or drops existing tables, so it is safe to run again:

```bash
npm run init-db
npm run create-admin      # uses ADMIN_EMAIL / ADMIN_PASSWORD from .env, or asks for them
```

**Option B — SQL script.** Import the schema and demo data with the MySQL client or MySQL Workbench
(*File → Run SQL Script*):

```bash
mysql -u root -p < database/careerai.sql
npm run create-admin
```

> `database/careerai.sql` drops and recreates the CareerAI tables.

Other commands: `npm run seed-db` (re-insert demo data; safe to run repeatedly).

The database contains 17 tables: the 12 core tables (`users`, `resumes`, `resume_analyses`, `skills`,
`user_skills`, `jobs`, `job_skills`, `interviews`, `interview_questions`, `interview_answers`,
`career_recommendations`, `learning_resources`), `learning_roadmaps` and `roadmap_items` (generated roadmaps
and per-step progress), and the Resume Builder tables `resume_templates`, `generated_resumes` and
`resume_sections`. See [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md)
for the ER diagram.

## AI configuration (Gemini or OpenAI)

Both providers use the same prompts, JSON validation and error handling. Choose one with `AI_PROVIDER`.

**OpenAI** (`AI_PROVIDER=openai`): create a key at <https://platform.openai.com/api-keys> and set
`OPENAI_API_KEY=...`. Optional: `OPENAI_MODEL` (default `gpt-5.4-mini`, fast and low-cost) and `OPENAI_TIMEOUT`
(default 60 seconds). Requests use OpenAI's JSON mode.

**Google Gemini** (`AI_PROVIDER=gemini`, the default):

1. Create a free API key at <https://aistudio.google.com/apikey>. The free tier allows only about 20 requests per
   model per day, which a single demo can use up.
2. Put it in `.env`: `GEMINI_API_KEY=...`
3. Optional settings:
   * `GEMINI_MODEL` (default `gemini-3.8-flash`). Any current Gemini text model that supports JSON output works
     (`gemini-2.5-flash` is being retired: from 1 December 2026 its requests are redirected to `gemini-3.5-flash-lite`).
   * `GEMINI_TIMEOUT`: seconds before a request is abandoned (default 60).
   * `AI_REQUESTS_PER_10_MIN`: per-user AI request limit (default 30).

The key is read only on the server, in `src/services/ai.js`. It is never sent to the browser.
If the key is missing or the AI provider is unavailable, users see a clear error message and a retry option.
CareerAI never shows invented results.

## Running the application

```bash
npm start
# or, restarting automatically when files change:
npm run dev
```

Open <http://127.0.0.1:5000>. Register a student account, or log in with the admin account you created.
`HOST` and `PORT` in `.env` change the address.

## Running the tests

```bash
npm test
```

The tests use an in-memory SQLite database and replace AI calls with a local fake, so they
need neither MySQL nor an API key. See [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Design

CareerAI uses a dark **"Obsidian"** design: near-black surfaces, soft white text, a violet-to-blue gradient
accent, *Instrument Serif* headings and *Geist* body text, with subtle motion that is switched off when the
operating system asks for reduced motion. It is implemented in `public/css/style.css`, `premium.css` and
`motion.css`. An axe-core scan of every page (desktop and mobile) reports no colour-contrast or other
accessibility violations. See [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md).

**Works offline.** Bootstrap, Bootstrap Icons, Chart.js and both fonts are bundled in `public/vendor/`
(checked against their official SRI/npm checksums), so the interface looks and works the same without
internet, for example in a classroom demo. Only the AI features need a connection.

## Using CareerAI

1. **Register** and complete your **profile**: education, interests, and at least 3 skills.
2. **Resume Builder**: pick a template, fill in the steps (the preview updates live), use *Improve wording*
   or *Fix grammar* and review each suggestion before accepting it. Then download the PDF or click
   *Analyse with AI* to score it and see the feedback next to your form.
3. **Resume Analyzer**: upload a PDF/DOCX, optionally with a target role. Review the score and
   suggestions, then click *Add skills to my profile*.
4. **Mock Interview**: choose a role, difficulty and number of questions, then answer in the chat.
   Each answer gets a score and feedback. The results page shows the final report.
5. **Career Guidance**: generate career recommendations from your profile.
6. **Job Matches / Skill Gap**: see match percentages and missing skills, then generate a **Learning Roadmap**
   from the gap and tick off steps as you complete them.
7. **Admin** (admin account): view statistics, manage students, jobs and skill categories.

## Security measures

* Passwords hashed with scrypt (Node's `crypto`); plain passwords are never stored. The hash format is the same as the earlier Python version, so existing accounts keep working.
* CSRF protection on every form and on JSON requests (`X-CSRFToken` header).
* Sequelize ORM with parameterised queries, so no string-built SQL.
* `HttpOnly` + `SameSite=Lax` session cookies (`Secure` when `SESSION_COOKIE_SECURE=true` or in production), strong session protection.
* Role guards (`adminRequired`, `studentRequired`). Every user-owned record is checked for ownership, and other users' records return 404.
* Uploads: extension whitelist, magic-byte signature check, 5 MB limit, random stored filenames, storage outside `public/`, owner-only download.
* Resume Builder: every field is validated server-side (lengths, email, `http(s)` URLs only, `YYYY-MM` dates, enumerations, max 25 entries per section). Text is escaped in the preview and the PDF. PDFs are stored under random names outside `public/` and are only downloadable by their owner.
* Content-Security-Policy with a per-request nonce: only CareerAI's own bundled scripts can run, so injected HTML cannot execute script (verified in Chrome).
* Prompt-injection hardening: user text sent to the AI is wrapped in data delimiters it cannot close.
* Login throttling: 5 failed attempts per email + IP lock that combination for 15 minutes (configurable).
* Changing your password signs the account out on every other device (sessions and remember-me cookies carry a fingerprint of the password hash); deactivated accounts are signed out on their next request.
* Open-redirect protection on `?next=` and on Referer-based redirects; logout is POST-only.
* Expired sessions return JSON 401 to the chat/editor APIs, so users see "session expired", not a broken page.
* `NODE_ENV=production` refuses to start without a `SECRET_KEY` and marks cookies `Secure`.
* Security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
* Secrets are only read from environment variables (`.env` is git-ignored).
* Per-user AI rate limiting, request timeouts, and friendly error pages (400/403/404/413/500).

## Honest limitations

* **Job listings are sample data.** The 12 seeded jobs are fictional and labelled *Sample*. Their button
  opens a real LinkedIn job search for that title. No live job API is connected. Admins can add real
  listings with real application URLs.
* **Interview evaluation is text-only.** CareerAI does not analyse voice, video or facial expressions.
  "Confidence" is inferred only from the wording of typed answers.
* **Learning resources.** Green links come from a curated catalogue of genuine resources. AI-suggested
  resource names are shown as web-search links. CareerAI never invents URLs.
* **Resume Builder PDFs** use the standard PDF fonts (Helvetica/Times), which cover Latin text. Characters
  outside Windows-1252 (emoji, Urdu/Arabic script and so on) are replaced with "?" and the user is warned.
  The HTML live preview closely mirrors each template, but it is not pixel-identical to the PDF.
* **AI writing assistant:** prompts forbid inventing facts, suggestions are never applied automatically,
  and any number in a suggestion that the user did not write is flagged for checking.
* AI feedback is guidance from a language model and can be imperfect.
* The AI rate limiter and the login throttle are in-process memory. It resets on restart and isn't shared between multiple server processes.
* The automated tests run on SQLite. The Node.js server was also checked page by page against a live MariaDB
  server and real OpenAI, but not against MySQL 8 itself. See the test report for exactly what was and was not verified.

## Further documentation

* [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md): architecture, modules, database design, ER diagram, use case diagram, data flow diagrams, AI design
* [docs/TEST_REPORT.md](docs/TEST_REPORT.md): test cases and results
* [docs/PRESENTATION_OUTLINE.md](docs/PRESENTATION_OUTLINE.md): university presentation outline
