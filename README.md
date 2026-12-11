# CareerAI

### AI-Powered Career Guidance, Resume Analysis & Mock Interview Platform

CareerAI is a client-server web application — a **React** single-page frontend talking to a **Node.js / Express REST API**
backed by **MySQL** — that helps students and job seekers prepare for employment using Google Gemini or OpenAI. Students can build professional resumes with an AI writing assistant and download them as PDF,
analyse their resumes, practise interactive mock interviews with
per-answer feedback, receive personalised career recommendations, see transparent skill-based job
matches, analyse skill gaps and follow learning roadmaps with progress tracking. Administrators manage
job listings, skills, students and view platform statistics.

> Web Technologies semester project · React · Vite · Node.js · Express · MySQL · Bootstrap 5 · Chart.js · Google Gemini / OpenAI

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
| 11 | **AI Career Assistant** | Chat button in the bottom-right corner of every student page. Answers questions about careers, skills, resumes, interviews and job hunting using the student's own profile, latest resume score and recent interview results; replies in the student's language (including Roman Urdu); suggests follow-up questions and links to the right CareerAI page; declines off-topic requests. The conversation stays in the browser tab and is cleared on logout |

## Technology stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, React Router 7, Vite 8, Bootstrap 5.3.3 (CSS), Bootstrap Icons 1.11.3, Chart.js 4 |
| Backend | Node.js 20+, Express 5 JSON REST API, cookie-session, Multer (uploads) |
| Database | MySQL 8 / MariaDB, Sequelize 6 ORM, mysql2 driver |
| AI | Google Gemini (`@google/genai` SDK) or OpenAI (`openai` SDK), chosen with `AI_PROVIDER` |
| Files | pdf.js (`pdfjs-dist`, PDF text), mammoth (DOCX text), PDFKit (PDF generation) |
| Testing | Node's built-in test runner (`node:test`) + Supertest, SQLite in memory |

Exact versions are pinned in [backend/package.json](backend/package.json), [frontend/package.json](frontend/package.json) and `package-lock.json`.

### Architecture

```
 Browser ── React SPA (frontend/) ──fetch /api/*  (JSON + session cookie + X-CSRF-Token)──▶ Express REST API (backend/) ──▶ MySQL
                                                                                                  └──▶ Gemini / OpenAI
```

* The **frontend** renders every page in the browser and talks to the server only through `/api/*` JSON endpoints.
* The **backend** never renders HTML: it validates input, enforces sessions, roles and ownership, calls the AI and returns JSON.
  Errors are always `{ "ok": false, "error": "..." }`; validation errors (422) add `errors: { field: [messages] }`.
* In development Vite serves the frontend on port 5173 and proxies `/api` to the API on port 5000.
  In production `npm run build` creates `frontend/dist`, which Express serves together with the API from one port.

## Project structure

```
CareerAI/
├── package.json            # npm workspaces (backend + frontend) and the top-level scripts
├── .env.example            # copy to .env
├── database/
│   └── careerai.sql        # MySQL schema + demo data
├── backend/                # Node.js / Express REST API
│   ├── server.js           # entry point (npm start)
│   ├── scripts/cli.js      # npm run init-db / seed-db / create-admin
│   ├── src/
│   │   ├── app.js          # application factory: security headers, sessions, CSRF, /api routes, JSON errors, serves frontend/dist
│   │   ├── config.js       # configuration, reads .env
│   │   ├── models.js       # 17 Sequelize models (same tables as database/careerai.sql)
│   │   ├── schemas.js      # request schemas and their server-side validation rules
│   │   ├── seed.js / seedData.json   # skills, sample jobs, learning resources, resume templates
│   │   ├── lib/
│   │   │   ├── router.js     # route registration, login/student/admin guards, ownership check, uploads, 405s
│   │   │   ├── session.js    # CSRF tokens, login/logout, session fingerprint
│   │   │   ├── validation.js # small validation library (fields, validators, 422 errors)
│   │   │   ├── serialize.js  # model → JSON shapes sent to the React app
│   │   │   ├── passwords.js  # scrypt password hashing
│   │   │   ├── dates.js      # date formatting for charts
│   │   │   └── http.js       # HTTP errors and helpers
│   │   ├── routes/           # one module per feature, all under /api
│   │   │   ├── auth.js       # /api/auth: me, register, login (with throttling), logout
│   │   │   ├── dashboard.js  # /api/dashboard, /api/profile (+ password, skills)
│   │   │   ├── resume.js     # /api/resumes: upload, analyse, import skills, download, delete
│   │   │   ├── builder.js    # /api/builder: templates, save, AI assistant, PDF, duplicate, analyse
│   │   │   ├── interview.js  # /api/interviews: setup, answer, finalize, history
│   │   │   ├── career.js     # /api/career, /api/roadmaps
│   │   │   ├── jobs.js       # /api/jobs, job detail, skill gap
│   │   │   ├── admin.js      # /api/admin: stats, students, activity, jobs, skills
│   │   │   └── assistant.js  # /api/assistant/chat: the corner AI career assistant
│   │   └── services/
│   │       ├── ai.js               # ALL AI calls, Gemini or OpenAI (prompts, JSON validation, errors, limits)
│   │       ├── resumeFiles.js      # upload validation, storage, text extraction
│   │       ├── builder.js          # builder validation, (de)serialisation, profile prefill
│   │       ├── pdf.js              # PDFKit generation for the 5 templates
│   │       └── recommendation.js   # skill matching algorithm, resources
│   ├── uploads/resumes/    # private resume storage (never served directly)
│   ├── uploads/generated/  # private Resume Builder PDFs (never served directly)
│   └── tests/              # API tests (node --test + Supertest)
├── frontend/               # React single-page application
│   ├── index.html
│   ├── vite.config.js      # dev server + /api proxy
│   └── src/
│       ├── main.jsx / App.jsx   # entry point and all routes
│       ├── api/client.js        # fetch wrapper: JSON, CSRF header, errors, 401 handling
│       ├── context/             # AuthContext (session), UiContext (flash messages, AI loading overlay)
│       ├── hooks/               # useApi (load data), useForm (forms + server validation errors)
│       ├── components/          # layout (sidebar, top bar), route guards, Field, Chart, Pagination, UI parts
│       ├── pages/               # student, resume, builder, interview, career, jobs, admin pages
│       ├── styles/              # the dark "Obsidian" design (style, premium, motion, resume-preview)
│       └── assets/fonts/        # bundled Geist + Instrument Serif fonts
└── docs/                   # documentation, diagrams, test report, presentation outline
```

## Installation

**Prerequisites:** Node.js 20 or newer (tested on 20.20), MySQL Server 8.0+ or MariaDB, a Google Gemini or OpenAI API key.

```bash
# 1. Get the code and enter the folder
cd CareerAI

# 2. Install dependencies (backend and frontend together, via npm workspaces)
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

The key is read only on the server, in `backend/src/services/ai.js`. It is never sent to the browser.
If the key is missing or the AI provider is unavailable, users see a clear error message and a retry option.
CareerAI never shows invented results.

## Running the application

**Development** (two servers, both reload on changes):

```bash
npm run dev
```

This starts the API on <http://127.0.0.1:5000> and the React dev server on <http://localhost:5173>.
Open **<http://localhost:5173>**; Vite forwards every `/api` request to the API.
(`npm run dev:backend` and `npm run dev:frontend` start them separately.)

**Production** (one server):

```bash
npm run build     # builds the React app into frontend/dist
npm start         # Express serves the API and the built app
```

Open <http://127.0.0.1:5000>. Register a student account, or log in with the admin account you created.
`HOST` and `PORT` in `.env` change the API address; set `API_URL` when running Vite against an API elsewhere.

## Running the tests

```bash
npm test
```

The tests call the REST API with Supertest. They use an in-memory SQLite database and replace AI calls with a
local fake, so they need neither MySQL nor an API key. See [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Design

CareerAI uses a dark **"Obsidian"** design: near-black surfaces, soft white text, a violet-to-blue gradient
accent, *Instrument Serif* headings and *Geist* body text, with subtle motion that is switched off when the
operating system asks for reduced motion. It is implemented in `frontend/src/styles/style.css`, `premium.css` and
`motion.css`. An axe-core scan of every page (desktop and mobile) reports no colour-contrast or other
accessibility violations. See [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md).

**Works offline.** Bootstrap, Bootstrap Icons, Chart.js and both fonts are installed from npm and bundled by Vite,
so the interface looks and works the same without internet, for example in a classroom demo. Only the AI features need a connection.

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
* CSRF protection on every state-changing API request: the React app reads the token from `GET /api/auth/me` and sends it in the `X-CSRF-Token` header (multipart uploads are checked after parsing).
* Sequelize ORM with parameterised queries, so no string-built SQL.
* `HttpOnly` + `SameSite=Lax` session cookies (`Secure` when `SESSION_COOKIE_SECURE=true` or in production), strong session protection.
* Role guards (`adminRequired`, `studentRequired`). Every user-owned record is checked for ownership, and other users' records return 404.
* Uploads: extension whitelist, magic-byte signature check, 5 MB limit, random stored filenames, private storage that is never served directly, owner-only download.
* Resume Builder: every field is validated server-side (lengths, email, `http(s)` URLs only, `YYYY-MM` dates, enumerations, max 25 entries per section). React escapes all text in the preview, and the PDF is generated from plain text. PDFs are stored under random names and are only downloadable by their owner.
* Content-Security-Policy `script-src 'self'` (no inline scripts): only CareerAI's own bundled scripts can run. React escapes user text, and the API only ever returns JSON.
* Prompt-injection hardening: user text sent to the AI is wrapped in data delimiters it cannot close.
* Login throttling: 5 failed attempts per email + IP lock that combination for 15 minutes (configurable).
* Changing your password signs the account out on every other device (sessions and remember-me cookies carry a fingerprint of the password hash); deactivated accounts are signed out on their next request.
* Open-redirect protection on the login page's `?next=` (local paths only); logout is POST-only.
* Every API error is JSON. An expired session returns 401, and the React app sends the user back to the login page.
* `NODE_ENV=production` refuses to start without a `SECRET_KEY` and marks cookies `Secure`.
* Security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
* Secrets are only read from environment variables (`.env` is git-ignored).
* Per-user AI rate limiting, request timeouts, and friendly error messages (400/403/404/405/413/422/429/500/503).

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
