# CareerAI

### AI-Powered Career Guidance, Resume Analysis & Mock Interview Platform

CareerAI is a Flask + MySQL web application that helps students and job seekers prepare for employment
using Google Gemini. Students can build professional resumes with an AI writing assistant and download them as PDF,
analyse their resumes, practise interactive mock interviews with
per-answer feedback, receive personalised career recommendations, see transparent skill-based job
matches, analyse skill gaps and follow learning roadmaps with progress tracking. Administrators manage
job listings, skills, students and view platform statistics.

> Web Technologies semester project · Flask · MySQL · Bootstrap 5 · Chart.js · Google Gemini

---

## Contents
1. [Features](#features)
2. [Technology stack](#technology-stack)
3. [Project structure](#project-structure)
4. [Installation](#installation)
5. [Database setup (MySQL)](#database-setup-mysql)
6. [Gemini API configuration](#gemini-api-configuration)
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
| 3 | **AI Resume Analyzer** | PDF/DOCX upload (type, signature and size validated), text extraction, Gemini analysis → score /100, six section scores, strengths, weaknesses, missing skills, improvements, recommended roles; import detected skills into profile |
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
| Backend | Python 3.11–3.13, Flask 3.1, Blueprints, Flask-Login, Flask-WTF (CSRF) |
| Database | MySQL 8, Flask-SQLAlchemy 3.1 / SQLAlchemy 2.1, PyMySQL |
| AI | Google Gemini via the official `google-genai` SDK |
| Files | pdfplumber (PDF), python-docx (DOCX), ReportLab (PDF generation) |
| Testing | pytest |

Exact versions are pinned in [requirements.txt](requirements.txt).

## Project structure

```
CareerAI/
├── app.py                  # entry point (python app.py)
├── config.py               # configuration classes, reads .env
├── extensions.py           # db, login_manager, csrf instances
├── requirements.txt
├── .env.example            # copy to .env
├── pytest.ini
├── database/
│   └── careerai.sql        # MySQL schema + demo data (generated from the models)
├── scripts/
│   └── generate_sql.py     # regenerates database/careerai.sql
├── app/
│   ├── __init__.py         # application factory, error handlers, security headers
│   ├── cli.py              # flask init-db / seed-db / create-admin
│   ├── decorators.py       # admin_required, student_required, ownership helper
│   ├── forms.py            # all Flask-WTF forms
│   ├── seed_data.py        # skills, sample jobs, learning resources
│   ├── auth/               # register, login, logout
│   ├── dashboard/          # landing page, dashboard, profile & skills
│   ├── resume/             # upload, analyse, results, download, delete
│   ├── builder/            # Resume Builder: templates, editor, AI assistant, PDF, analysis link
│   ├── interview/          # setup, chat, answer API, results, history
│   ├── career/             # career guidance, learning roadmaps
│   ├── jobs/               # job matches, job detail, skill gap analyzer
│   ├── admin/              # statistics, students, activity, jobs, skills
│   ├── services/
│   │   ├── ai_service.py              # ALL Gemini calls (prompts, JSON validation, errors, limits)
│   │   ├── resume_service.py          # upload validation, storage, text extraction
│   │   ├── resume_builder_service.py  # builder validation, (de)serialisation, profile prefill
│   │   ├── pdf_service.py             # ReportLab PDF generation for the 5 templates
│   │   └── recommendation_service.py  # skill matching algorithm, resources
│   ├── models/__init__.py  # 17 SQLAlchemy models
│   ├── templates/          # Jinja2 templates (base.html shared layout)
│   └── static/             # css/ (style, resume-preview), js/ (main, interview, charts, builder), images/
├── uploads/resumes/        # private resume storage (not web-accessible)
├── uploads/generated/      # private Resume Builder PDFs (not web-accessible)
├── tests/                  # 176 pytest tests
└── docs/                   # documentation, diagrams, test report, presentation outline
```

## Installation

**Prerequisites:** Python 3.11+ (tested on 3.13.7), MySQL Server 8.0+, a Google Gemini API key.

```bash
# 1. Get the code and enter the folder
cd CareerAI

# 2. Create and activate a virtual environment
python -m venv venv
# Windows (PowerShell):
venv\Scripts\Activate.ps1
# macOS / Linux:
source venv/bin/activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Create your configuration
copy .env.example .env      # Windows
cp .env.example .env        # macOS / Linux
```

Edit `.env` and set at least `SECRET_KEY`, `MYSQL_PASSWORD`, `GEMINI_API_KEY`, `ADMIN_EMAIL` and
`ADMIN_PASSWORD`. Generate a secret key with:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

## Database setup (MySQL)

Make sure the MySQL server is running and the credentials in `.env` are correct. Choose **one** option:

**Option A — Flask CLI (recommended).** Creates the `careerai_db` database if missing, all tables, and demo data:

```bash
flask --app app init-db
flask --app app create-admin      # uses ADMIN_EMAIL / ADMIN_PASSWORD from .env
```

**Option B — SQL script.** Import the schema and demo data with the MySQL client or MySQL Workbench
(*File → Run SQL Script*):

```bash
mysql -u root -p < database/careerai.sql
flask --app app create-admin
```

> `database/careerai.sql` drops and recreates the CareerAI tables. It is generated from the models with
> `python scripts/generate_sql.py`, so it always matches the code.

Other commands: `flask --app app seed-db` (re-insert demo data; safe to run repeatedly).

The database contains 17 tables: the 12 core tables (`users`, `resumes`, `resume_analyses`, `skills`,
`user_skills`, `jobs`, `job_skills`, `interviews`, `interview_questions`, `interview_answers`,
`career_recommendations`, `learning_resources`), `learning_roadmaps` and `roadmap_items` (generated roadmaps
and per-step progress), and the Resume Builder tables `resume_templates`, `generated_resumes` and
`resume_sections`. See [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md)
for the ER diagram.

## Gemini API configuration

1. Create a free API key at <https://aistudio.google.com/apikey>.
2. Put it in `.env`: `GEMINI_API_KEY=...`
3. Optional settings:
   * `GEMINI_MODEL` (default `gemini-2.5-flash`). Any current Gemini text model that supports JSON output works.
   * `GEMINI_TIMEOUT`: seconds before a request is abandoned (default 60).
   * `AI_REQUESTS_PER_10_MIN`: per-user AI request limit (default 30).

The key is read only on the server, in `app/services/ai_service.py`. It is never sent to the browser.
If the key is missing or Gemini is unavailable, users see a clear error message and a retry option.
CareerAI never shows invented results.

## Running the application

```bash
python app.py
# or
flask --app app run --debug
```

Open <http://127.0.0.1:5000>. Register a student account, or log in with the admin account you created.

## Running the tests

```bash
pytest
```

The tests use an in-memory SQLite database and replace Gemini calls with deterministic fakes, so they
need neither MySQL nor an API key. Latest result: **176 passed**. See [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Design

CareerAI uses an **"Ink & Ivory"** design: warm ivory surfaces, deep ink-navy text, a single emerald accent,
*Instrument Serif* headings and *Geist* body text. It was designed in Claude Design and implemented in
`app/static/css/style.css`. All text meets WCAG AA contrast, and an axe-core scan reports no serious or critical
accessibility issues on any page. See [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md) §10.

**Works offline.** Bootstrap, Bootstrap Icons, Chart.js and both fonts are bundled in `app/static/vendor/`
(checked against their official SRI/npm checksums), so the interface looks and works the same without
internet, for example in a classroom demo. Only the Gemini AI features need a connection.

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

* Passwords hashed with Werkzeug (scrypt); plain passwords are never stored.
* CSRF protection on every form and on JSON requests (`X-CSRFToken` header).
* SQLAlchemy ORM with parameterised queries, so no string-built SQL.
* `HttpOnly` + `SameSite=Lax` session cookies (`Secure` when `SESSION_COOKIE_SECURE=true` or in production), strong session protection.
* Role decorators (`admin_required`, `student_required`). Every user-owned record is checked for ownership, and other users' records return 404.
* Uploads: extension whitelist, magic-byte signature check, 5 MB limit, random stored filenames, storage outside `static/`, owner-only download.
* Resume Builder: every field is validated server-side (lengths, email, `http(s)` URLs only, `YYYY-MM` dates, enumerations, max 25 entries per section). Text is escaped in the preview and the PDF. PDFs are stored under random names outside `static/` and are only downloadable by their owner.
* Content-Security-Policy with a per-request nonce: only CareerAI's own bundled scripts can run, so injected HTML cannot execute script (verified in Chrome).
* Prompt-injection hardening: user text sent to Gemini is wrapped in data delimiters it cannot close.
* Login throttling: 5 failed attempts per email + IP lock that combination for 15 minutes (configurable).
* Changing your password signs the account out on every other device (sessions and remember-me cookies carry a fingerprint of the password hash); deactivated accounts are signed out on their next request.
* Open-redirect protection on `?next=` and on Referer-based redirects; logout is POST-only.
* Expired sessions return JSON 401 to the chat/editor APIs, so users see "session expired", not a broken page.
* `FLASK_ENV=production` refuses to start without a `SECRET_KEY`.
* Security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
* Secrets are only read from environment variables (`.env` is git-ignored).
* Prompt-injection mitigation: user text is wrapped in delimiters and the model is told to treat it as data.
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
* During development the automated tests ran against SQLite, not a live MySQL server, and no real Gemini
  API calls were made (no key was available). See the test report for exactly what was and was not verified.

## Further documentation

* [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md): architecture, modules, database design, ER diagram, use case diagram, data flow diagrams, AI design
* [docs/TEST_REPORT.md](docs/TEST_REPORT.md): test cases and results
* [docs/PRESENTATION_OUTLINE.md](docs/PRESENTATION_OUTLINE.md): university presentation outline
