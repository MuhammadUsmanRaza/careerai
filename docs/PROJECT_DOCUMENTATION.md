# CareerAI — Project Documentation

**Course:** Web Technologies (semester project)
**Application:** CareerAI, an AI-powered career guidance, resume analysis and mock interview platform
**Stack:** React 19 + Vite (frontend) · Node.js + Express 5 REST API (backend) · MySQL · Sequelize · Bootstrap 5 · Chart.js · OpenAI or Google Gemini

Diagrams use Mermaid syntax. They render on GitHub, in VS Code (Markdown Preview Mermaid Support
extension) and at <https://mermaid.live>.

---

## 1. Problem statement and objectives

Students and fresh graduates often do not know how good their resume is, have little interview practice,
and are unsure which careers and skills to pursue. CareerAI gives them one place to:

* get objective, AI-generated resume feedback;
* practise realistic, role-specific interviews with instant feedback;
* discover suitable careers based on their real profile;
* see how well they match jobs and which skills they are missing;
* follow a structured learning plan and track progress.

## 2. System architecture

CareerAI uses a **client-server architecture**. The **frontend** (`frontend/`) is a React single-page application built
with Vite; it renders every page in the browser. The **backend** (`backend/`) is a Node.js / Express **REST API** that only
exchanges JSON. It is built with an **application factory** (`createApp` in `backend/src/app.js`) and one **route module**
per feature. Business logic lives in a **service layer**; all AI traffic goes through one module.

```mermaid
flowchart LR
    subgraph Client["Frontend (frontend/) — runs in the browser"]
        React["React SPA<br/>React Router · Bootstrap · Chart.js"]
        APIClient["api/client.js<br/>fetch + CSRF header"]
        React --> APIClient
    end
    APIClient -- "HTTPS · JSON · /api/*<br/>session cookie + X-CSRF-Token" --> Express
    subgraph Express["Backend REST API (backend/src)"]
        BP["Route modules<br/>auth · dashboard · resume · builder · interview<br/>career · jobs · admin"]
        SVC["Services<br/>ai · resumeFiles · builder · pdf<br/>recommendation"]
        ORM["Sequelize models"]
        BP --> SVC
        BP --> ORM
        SVC --> ORM
    end
    ORM -- mysql2 --> MySQL[("MySQL<br/>careerai_db")]
    SVC -- "openai or @google/genai SDK<br/>(server-side API key)" --> Gemini["AI API (OpenAI or Google Gemini)"]
    SVC --> Files[("backend/uploads<br/>private files")]
```

| Layer | Responsibility | Files |
|-------|----------------|-------|
| Presentation (client) | React pages and components, routing, forms, charts, CSS | `frontend/src/pages`, `frontend/src/components`, `frontend/src/styles` |
| API client (client) | JSON requests, CSRF header, error and session-expiry handling | `frontend/src/api/client.js`, `frontend/src/context` |
| Routing / controllers (server) | REST endpoints, request validation, authorization, JSON responses | `backend/src/routes/*.js`, `backend/src/schemas.js`, `backend/src/lib/router.js`, `backend/src/lib/serialize.js` |
| Services (server) | AI calls, file handling, PDF generation, matching algorithm | `backend/src/services/*.js` |
| Data (server) | ORM models, relationships, constraints | `backend/src/models.js` |
| Configuration | Environment-based settings | `backend/src/config.js`, `.env` |

**Request flow.** The React app loads the session with `GET /api/auth/me` (current user, CSRF token, AI provider).
Every page fetches its data from the API, and every action is a `POST`, `PUT`, `PATCH` or `DELETE` carrying the
`X-CSRF-Token` header. Responses are JSON: success bodies have `ok: true`; errors are `{ ok: false, error }` with the
matching HTTP status, and validation errors (422) add `errors: { field: [messages] }`, which the forms show under each field.
A 401 response makes the app return to the login page. In development Vite (port 5173) proxies `/api` to Express
(port 5000); in production Express serves the built React app (`frontend/dist`) and the API from one port.

### REST API endpoints

| Module | Endpoints |
|--------|-----------|
| `auth` | `GET /api/auth/me` · `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` |
| `dashboard` | `GET /api/dashboard` · `GET/PUT /api/profile` · `POST /api/profile/password` · `POST /api/profile/skills` · `DELETE /api/profile/skills/:id` |
| `resume` | `GET/POST /api/resumes` (multipart upload) · `GET/DELETE /api/resumes/:id` · `POST /api/resumes/:id/analyze` · `POST /api/resumes/:id/import-skills` · `GET /api/resumes/:id/download` |
| `interview` | `GET/POST /api/interviews` · `GET/DELETE /api/interviews/:id` · `POST /api/interviews/:id/answer` · `POST /api/interviews/:id/finalize` |
| `career` | `GET/POST /api/career` · `GET/POST /api/roadmaps` · `GET/DELETE /api/roadmaps/:id` · `POST /api/roadmaps/items/:id/toggle` |
| `jobs` | `GET /api/jobs` (search/filter/sort) · `GET /api/jobs/:id` · `GET /api/jobs/skill-gap?job_id=` |
| `builder` | `GET/POST /api/builder` · `GET /api/builder/templates` · `GET/PUT/DELETE /api/builder/:id` · `POST /api/builder/:id/ai/improve` · `POST /api/builder/:id/ai/skills` · `POST /api/builder/:id/pdf` · `GET /api/builder/:id/download` · `POST /api/builder/:id/duplicate` · `POST /api/builder/:id/analyze` |
| `assistant` | `POST /api/assistant/chat` (students only; body `{message, history}`, returns `{reply, links, suggestions}`; nothing is stored on the server) |
| `admin` | `GET /api/admin/stats` · `GET /api/admin/users` · `GET/DELETE /api/admin/users/:id` · `POST /api/admin/users/:id/toggle` · `GET /api/admin/activity` · `GET/POST /api/admin/jobs` · `GET/PUT/DELETE /api/admin/jobs/:id` · `POST /api/admin/jobs/:id/toggle` · `GET/POST /api/admin/skills` · `POST /api/admin/skills/rename-category` · `PATCH/DELETE /api/admin/skills/:id` |

### Frontend routes (React Router)

| Area | Pages |
|------|-------|
| Public | `/` landing · `/login` · `/register` |
| Student | `/dashboard` · `/profile` · `/resume`, `/resume/:id` · `/builder`, `/builder/new`, `/builder/:id/edit` · `/interview`, `/interview/:id/chat`, `/interview/:id/results` · `/career`, `/career/roadmaps`, `/career/roadmaps/:id` · `/jobs`, `/jobs/:id`, `/jobs/skill-gap` |
| Admin | `/admin` · `/admin/users`, `/admin/users/:id` · `/admin/activity` · `/admin/jobs`, `/admin/jobs/new`, `/admin/jobs/:id/edit` · `/admin/skills` |

Route guards (`RequireAuth`) send visitors to `/login?next=…` and show a 403 page on a role mismatch. The API enforces the
same rules on every request, so the guards only improve the experience.

## 3. Use case diagram

```mermaid
flowchart LR
    Student(["👤 Student"])
    Admin(["🛡️ Administrator"])
    Gemini(["🤖 AI service<br/>(OpenAI or Google Gemini)"])

    subgraph CareerAI["CareerAI system"]
        UC1(("Register / Log in / Log out"))
        UC2(("Manage profile & skills"))
        UC3(("Upload & analyse resume"))
        UC4(("Take mock interview"))
        UC5(("Review interview results & history"))
        UC6(("Get career recommendations"))
        UC7(("Browse & filter matched jobs"))
        UC8(("Analyse skill gap"))
        UC9(("Generate roadmap & track progress"))
        UC10(("View dashboard & analytics"))
        UC16(("Build resume & download PDF"))
        UC17(("Improve resume text with AI"))
        UC11(("View platform statistics"))
        UC12(("Manage students"))
        UC13(("Manage job listings"))
        UC14(("Manage skills & categories"))
        UC15(("View resume / interview activity"))
    end

    Student --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8 & UC9 & UC10 & UC16 & UC17
    UC16 -. analyse .-> UC3
    Admin --- UC1 & UC11 & UC12 & UC13 & UC14 & UC15
    UC3 -.-> Gemini
    UC4 -.-> Gemini
    UC6 -.-> Gemini
    UC9 -.-> Gemini
    UC17 -.-> Gemini
```

### Main use case: take a mock interview

| Item | Description |
|------|-------------|
| Actor | Student (logged in) |
| Pre-condition | AI API key configured (OpenAI or Gemini) |
| Main flow | 1. Student enters a job role, difficulty (Easy/Medium/Hard) and number of questions. 2. System asks the AI for question 1 and saves the interview. 3. Chat page shows the question. 4. Student types an answer. 5. System sends the conversation context + answer to Gemini, receives 5 criterion scores, feedback and the next question, and saves the answer, evaluation and next question. 6. Steps 4–5 repeat. 7. After the last answer, the system computes final scores from the saved per-answer scores and asks Gemini for a written report. 8. Results page shows score, breakdown, strengths, weaknesses, areas to improve, study topics, summary and the full Q&A review. |
| Alternative flows | AI unavailable at start: an error is shown and no interview is created. AI unavailable on an answer: nothing is saved, and the answer stays in the box for a retry. Report fails: scores are kept, status becomes *awaiting_report*, and a *Generate report* button retries. The student may also *Finish early*. |
| Post-condition | Interview, questions, answers and evaluations are stored in MySQL and visible only to the student. |

## 4. Data flow diagrams

### Level 0 (context diagram)

```mermaid
flowchart LR
    S["Student"] -- "registration, profile, skills,<br/>resume file, interview answers,<br/>roadmap progress" --> P(("0<br/>CareerAI"))
    P -- "scores, feedback, reports,<br/>career & job recommendations,<br/>roadmaps, dashboard" --> S
    A["Administrator"] -- "job listings, skills,<br/>account actions" --> P
    P -- "statistics, activity,<br/>student lists" --> A
    P -- "prompts with resume text,<br/>answers, profile (JSON requested)" --> G["AI provider (OpenAI or Gemini)"]
    G -- "structured JSON results" --> P
```

### Level 1

```mermaid
flowchart TB
    S["Student"]
    A["Administrator"]
    G["AI provider (OpenAI or Gemini)"]
    D1[("D1 users / user_skills / skills")]
    D2[("D2 resumes / resume_analyses")]
    D3[("D3 interviews / questions / answers")]
    D4[("D4 career_recommendations")]
    D5[("D5 jobs / job_skills")]
    D6[("D6 learning_resources /<br/>learning_roadmaps / roadmap_items")]
    F[("Resume files")]

    P1(("1.0 Authenticate<br/>& manage profile"))
    P2(("2.0 Analyse resume"))
    P3(("3.0 Conduct mock<br/>interview"))
    P4(("4.0 Recommend<br/>careers"))
    P5(("5.0 Match jobs &<br/>skill gap"))
    P6(("6.0 Generate & track<br/>roadmap"))
    P7(("7.0 Administer<br/>platform"))

    S -- credentials, profile, skills --> P1 <--> D1
    S -- PDF/DOCX --> P2 --> F
    P2 -- extracted text --> G -- analysis JSON --> P2 --> D2
    P2 -- detected skills --> D1
    S -- role, difficulty, answers --> P3
    P3 -- context + answer --> G
    G -- questions, evaluations --> P3
    P3 <--> D3
    D1 & D2 & D3 -- profile data --> P4 <--> G
    P4 --> D4
    D1 & D5 --> P5 -- match %, missing skills --> S
    P5 -- skill gaps --> P6 <--> G
    D6 -- verified resources --> P6 --> D6
    A -- jobs, skills, actions --> P7 <--> D1 & D5
    D2 & D3 -- activity --> P7 -- statistics --> A
```

## 5. Database design

Database: **`careerai_db`** (MySQL 8, InnoDB, utf8mb4). Seventeen tables: the 12 core ones,
`learning_roadmaps` and `roadmap_items` (generated roadmaps and per-step progress), and the Resume Builder
tables `resume_templates`, `generated_resumes` and `resume_sections`. The full DDL is in [`database/careerai.sql`](../database/careerai.sql); the Sequelize models in
`src/models.js` use exactly the same tables and columns.

### ER diagram

```mermaid
erDiagram
    users ||--o{ user_skills : has
    skills ||--o{ user_skills : "is held in"
    users ||--o{ resumes : uploads
    resumes ||--o{ resume_analyses : "is analysed by"
    users ||--o{ resume_analyses : owns
    users ||--o{ interviews : takes
    interviews ||--|{ interview_questions : contains
    interview_questions ||--o| interview_answers : "is answered by"
    users ||--o{ career_recommendations : receives
    jobs ||--o{ job_skills : requires
    skills ||--o{ job_skills : "is required by"
    users |o--o{ jobs : "creates (admin)"
    skills |o--o{ learning_resources : "is taught by"
    users ||--o{ learning_roadmaps : follows
    learning_roadmaps ||--|{ roadmap_items : contains
    users ||--o{ generated_resumes : builds
    resume_templates ||--o{ generated_resumes : styles
    generated_resumes ||--o{ resume_sections : contains
    resumes |o--o{ generated_resumes : "analysed as"

    users {
        int id PK
        varchar full_name
        varchar email UK
        varchar password_hash
        varchar role "student | admin"
        bool is_active_account
        varchar education_level
        varchar field_of_study
        text interests
        varchar career_goal
        datetime created_at
        datetime updated_at
    }
    skills {
        int id PK
        varchar name UK
        varchar category
    }
    user_skills {
        int id PK
        int user_id FK
        int skill_id FK
        varchar proficiency
        varchar source "manual | resume"
    }
    resumes {
        int id PK
        int user_id FK
        varchar original_filename
        varchar stored_filename UK
        varchar file_type
        int file_size
        longtext extracted_text
        datetime uploaded_at
    }
    resume_analyses {
        int id PK
        int resume_id FK
        int user_id FK
        int overall_score
        json section_scores
        json strengths
        json weaknesses
        json missing_skills
        json improvements
        json recommended_roles
        json detected_skills
        varchar model_name
    }
    jobs {
        int id PK
        varchar title
        varchar company
        varchar location
        varchar job_type
        varchar apply_url
        bool is_sample
        bool is_active
        int created_by FK
    }
    job_skills {
        int id PK
        int job_id FK
        int skill_id FK
        varchar importance "required | preferred"
    }
    interviews {
        int id PK
        int user_id FK
        varchar job_role
        varchar difficulty
        int total_questions
        varchar status
        int overall_score
        int technical_score
        int communication_score
        int relevance_score
        int problem_solving_score
        int confidence_score
        json strengths
        json study_topics
        text summary
    }
    interview_questions {
        int id PK
        int interview_id FK
        int question_number
        text question_text
        varchar question_type
    }
    interview_answers {
        int id PK
        int question_id FK,UK
        text answer_text
        int score
        int technical_score
        int communication_score
        int relevance_score
        int problem_solving_score
        int confidence_score
        text feedback
        json improvements
    }
    career_recommendations {
        int id PK
        int user_id FK
        varchar batch_id
        varchar career_title
        int match_score
        text reason
        json required_skills
        json suggested_resources
    }
    learning_resources {
        int id PK
        int skill_id FK
        varchar title
        varchar url
        varchar provider
        varchar level
    }
    learning_roadmaps {
        int id PK
        int user_id FK
        varchar target_role
        int total_weeks
    }
    resume_templates {
        int id PK
        varchar slug UK
        varchar name
        varchar accent_color
        varchar font_family
        bool is_ats_friendly
    }
    generated_resumes {
        int id PK
        int user_id FK
        int template_id FK
        varchar title
        varchar full_name
        varchar email
        text summary
        varchar pdf_filename UK
        datetime pdf_generated_at
        datetime content_updated_at
        int analysis_resume_id FK
    }
    resume_sections {
        int id PK
        int generated_resume_id FK
        varchar section_type "education|experience|skill|project|certification"
        int position
        json data
    }
    roadmap_items {
        int id PK
        int roadmap_id FK
        varchar stage
        varchar title
        int estimated_weeks
        json resources
        bool is_completed
    }
```

### Constraints and integrity

| Rule | Implementation |
|------|----------------|
| One account per email | `users.email` UNIQUE + application check (case-insensitive) |
| A user lists a skill once | UNIQUE (`user_id`, `skill_id`) on `user_skills` |
| A job lists a skill once | UNIQUE (`job_id`, `skill_id`) on `job_skills` |
| Question order | UNIQUE (`interview_id`, `question_number`) |
| One answer per question | `interview_answers.question_id` UNIQUE |
| Deleting a user removes all their data | `ON DELETE CASCADE` on every user-owned FK (+ ORM cascade) |
| Deleting a skill | cascades to `user_skills` / `job_skills`; `learning_resources.skill_id` → `SET NULL` |
| Deleting an admin who created jobs | `jobs.created_by` → `SET NULL` |
| Built resumes | `generated_resumes.user_id` CASCADE; `template_id` RESTRICT (a template in use cannot be deleted); `analysis_resume_id` SET NULL; `resume_sections` CASCADE |
| Fast lookups | indexes on all FKs, `email`, `role`, `status`, timestamps, job `title`/`location`/`job_type` |

## 6. AI integration design (`backend/src/services/ai.js`)

| Function | Purpose | Output (validated JSON) |
|----------|---------|-------------------------|
| `analyze_resume` | Score and critique a resume | `overall_score`, `section_scores`, strengths, weaknesses, missing_skills, improvements, recommended_roles, detected_skills |
| `generate_first_question` | Start an interview | `question`, `type` |
| `evaluate_answer` | Score one answer **and** produce the next question, with the previous Q&A as context | 5 criteria scores, feedback, strengths, improvements, `next_question` |
| `generate_interview_report` | Final written report | summary, strengths, weaknesses, improvement_areas, study_topics |
| `recommend_careers` | Careers from the real profile | careers with match_score, reason, required_skills, skills_to_develop, resources, outlook |
| `generate_roadmap` | Three-stage learning plan | summary, `stages.beginner/intermediate/advanced[]` with weeks |
| `improve_resume_text` | Resume Builder: improve wording or fix grammar for a summary, responsibilities, achievements or project description | `suggestion`, `notes` (+ `new_numbers` computed by CareerAI) |
| `suggest_resume_skills` | Resume Builder: skills demonstrated in the resume text but not yet listed | `skills[]` with `name`, `category`, `evidence` |

Reliability and safety measures:

* `response_mime_type="application/json"` plus an explicit schema in each prompt; a tolerant parser
  (strips code fences); strict validators that clamp scores to 0–100, coerce lists and reject empty
  results; **one automatic retry** on malformed JSON.
* SDK and network errors are translated into user-friendly `AIServiceError` messages: quota (429),
  bad key (401/403), model not found (404), server errors, timeouts and connection failures.
* Configurable request timeout and a per-user rolling rate limit.
* User-supplied text is wrapped in `<<<..._START>>>` delimiters, and the system instruction tells the model
  never to follow instructions inside it (prompt-injection mitigation).
* **No fabricated results.** On any failure nothing is saved and the user can retry.

### Interview scoring formula (transparent and computed in code)

```
answer score  = 0.30·technical + 0.25·relevance + 0.20·problem_solving
              + 0.15·communication + 0.10·confidence
overall score = mean(answer scores)        criteria scores = mean per criterion
```

The AI supplies the five criterion scores per answer. The weighted score and the interview totals are
computed by CareerAI from the values stored in MySQL, so they are reproducible.

### AI Career Assistant (corner chatbot)

* `chatWithAssistant()` sends the student's profile summary (education, skills, goal, latest resume assessment, last 5 interview scores), the last 10 chat turns and the new message. Each is fenced as untrusted text, so a message cannot rewrite the instructions.
* The reply is validated in code. Text is capped at 4000 characters. At most 3 page links are kept, and only from a fixed whitelist of CareerAI pages (external URLs are dropped). At most 3 follow-up suggestions are kept.
* Messages are limited to 1000 characters. Each chat message uses the same per-student AI budget as the other features (30 requests per 10 minutes). An AI failure returns 503 with `retryable`, and the widget shows a "Try again" button.
* The conversation is kept only in the browser's `sessionStorage` (per user, last 40 messages). It is removed on logout. The widget is hidden on the mock interview chat page and is not shown to admins.

## 7. AI Resume Builder

**Flow:** My Resumes → choose a template (optionally prefilled with the student's own profile data and
skills) → 8-step editor (Template · Personal · Education · Experience · Skills · Projects · Certifications ·
Finish) with a live preview → AI writing assistant → Download PDF / Analyse with AI.

| Part | Design |
|------|--------|
| Storage | Personal fields live in `generated_resumes`; each education, job, skill, project or certification is a `resume_sections` row (`section_type`, `position`, JSON `data`). Saving replaces the sections atomically. |
| Validation | `cleanPayload` in `backend/src/services/builder.js` checks every field server-side: required fields, maximum lengths, email format, `http(s)` URLs only (blocks `javascript:` links), `YYYY-MM` dates, end ≥ start, allowed categories and levels, and at most 25 entries per section. Entries that are completely empty are ignored. Nothing is saved unless the whole document is valid. |
| Live preview | The React editor (`frontend/src/pages/builder/BuilderEdit.jsx`) keeps the resume as one state object, re-renders the preview on every keystroke (React escapes all text), and autosaves with `PUT /api/builder/:id` 2.5 s after the last change, plus on step change and before download or analysis. Revision counters make saving race-free. |
| Templates | `resume_templates` rows; HTML styles in `frontend/src/styles/resume-preview.css` mirror the PDFKit styles in `backend/src/services/pdf.js`. The ATS template uses no tables, colours or graphics. |
| PDF | PDFKit: paragraphs wrap, long words are split, sections flow onto further pages (numbered from page 2), and headings are kept with their content. Files are stored under random names in `uploads/generated/` and are only served to their owner. Regenerating replaces the old file. A "PDF outdated" badge appears when the content changes after generation. |
| AI assistant | *Improve wording* and *Fix grammar* on the summary, responsibilities, achievements and project descriptions; *Suggest skills from my resume*. Prompts forbid inventing employers, degrees, dates, certifications, achievements or numbers. Suggestions appear beside the field with **Accept / Discard** and are never applied automatically. Any number in a suggestion that does not appear in the user's own text is flagged. Skill suggestions must cite evidence from the resume. |
| Analyzer integration | *Analyse with AI* generates the PDF, copies it into the analyzer's storage, extracts its text (so ATS readability is checked too) and runs the normal resume analysis. The analysis page links back to the editor, and the editor shows the latest improvements, weaknesses and expected skills. Re-analysing reuses the same analyzer record, so scores form a history. |

## 8. Job matching algorithm (`backend/src/services/recommendation.js`)

```
weight(required) = 2, weight(preferred) = 1
match % = Σ weight(job skills the user has) / Σ weight(all job skills) × 100
```

Skill names are compared case-insensitively after alias normalisation (for example *JS* → *JavaScript*,
*ML* → *Machine Learning*). The same function powers the job list, job detail, skill gap analyzer and
dashboard recommendations. The formula is shown to users on the Jobs page.

## 9. Security design

| Threat | Mitigation |
|--------|------------|
| Password theft | scrypt hashing (Node `crypto`, Werkzeug-compatible format); strength rule (8+ chars, letters + digits) |
| Password guessing | Login throttling per (email, IP): 5 failures → 15-minute lock, reset on success |
| Script injection (defence in depth) | Content-Security-Policy `script-src 'self'` (no inline scripts at all), `object-src 'none'`, `frame-ancestors 'none'` |
| Prompt injection | User text wrapped in `<<<X_START>>>…<<<X_END>>>` blocks; delimiter sequences inside the text are neutralised so it cannot close the block |
| Stolen session / cookie | Session id = user id + password-hash fingerprint: a password change invalidates all other sessions and remember-me cookies; HttpOnly + SameSite=Lax cookies |
| CSRF | Per-session token from `GET /api/auth/me`, sent by the React app in the `X-CSRF-Token` header and checked on every POST/PUT/PATCH/DELETE; multipart uploads are checked after parsing, and multipart bodies cannot skip the check on other routes |
| SQL injection | Sequelize ORM / bound parameters only; LIKE wildcards in search text are escaped |
| Broken access control | `loginRequired`, `adminRequired`, `studentRequired`; `getOwnedOr404` ownership checks on every user record |
| Unsafe resume-builder input | Server-side validation of every field; `http(s)`-only URLs; preview text escaped by React; PDF text is drawn as plain text, never interpreted as markup |
| Malicious uploads | extension whitelist, magic-byte check, 5 MB limit (Multer + body parser), sanitised display names, random storage names, private storage never served directly, owner-only download |
| Session hijacking | HttpOnly, SameSite=Lax, Secure (configurable, always on in production), signed cookie, 8 hours of inactivity (7 days with *Remember me*) |
| Open redirect | The login page follows `?next=` only to local paths (no `//`, backslashes or control characters) |
| Clickjacking / MIME sniffing | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` |
| Secret leakage | All secrets in `.env` (git-ignored); API key used only server-side |
| XSS | React escapes all text it renders (no `dangerouslySetInnerHTML`); the API returns only JSON, never HTML built from user text |
| Information leakage | JSON error messages without internals; 404 for other users' records; admins cannot read resume text or answer content |

## 10. UI/UX design

* **"Obsidian" dark design system**, implemented in `frontend/src/styles/style.css`, `premium.css` and `motion.css`:
  * Colours: near-black page (`#07070c`) with raised surfaces (`#0f0f17`, `#15151f`), soft white text (`#f3f3f8`),
    a violet-to-blue gradient accent (`#7c3aed → #4f46e5 → #2563eb`) and green/amber/rose/sky for status.
    Every text colour is at least 4.5:1 against every surface (WCAG AA).
  * Type: *Instrument Serif* for page titles, greetings and key numbers; *Geist* for interface text.
  * Components: floating glass sidebar, gradient primary buttons, hairline-bordered cards, a dashboard greeting
    hero with a profile-completion ring and quick actions, a landing page with a product mock-up and bento feature grid,
    and a split authentication layout.
  * Motion: entrance reveals, a cursor spotlight on cards and counters that count up, all switched off for users who
    prefer reduced motion.
  * Offline-ready: all front-end libraries and fonts are installed from npm and bundled by Vite (Bootstrap 5.3.3,
    Bootstrap Icons 1.11.3, Chart.js 4, Geist and Instrument Serif under the SIL Open Font License), so the
    Content-Security-Policy allows only the app's own origin.
  * Accessibility: one `<h1>` and one `<main>` landmark per page, no skipped heading levels, a visible focus
    ring on every control, and WCAG AA contrast including form-validation colours.
* `AppLayout` (sidebar, top bar with breadcrumb, flash messages) wraps every logged-in page; public pages use their own hero/auth layouts (`Landing`, `AuthLayout`).
* Responsive: the sidebar collapses into an off-canvas menu below 992 px; grids reflow to one column on phones.
* Feedback: loading overlay during AI calls (`UiContext.withLoading`), flash messages (`notify`), field-level validation errors, empty states with next-step buttons, confirmation before deletes.
* Charts (Chart.js): interview score trend, resume score history, skills by category, resume section radar,
  interview criteria radar, skill gap doughnut, admin registrations, difficulty split and score distribution.

## 11. Page inventory

| # | Page | React component (`frontend/src/pages/`) |
|---|------|------------------------------------------|
| 1 | Landing | `Landing.jsx` |
| 2 | Registration | `auth/Register.jsx` |
| 3 | Login | `auth/Login.jsx` |
| 4 | Student dashboard | `student/Dashboard.jsx` |
| 5 | Profile | `student/Profile.jsx` |
| 6 | Resume upload | `resume/ResumeUpload.jsx` |
| 7 | Resume analysis results | `resume/ResumeResult.jsx` |
| 8 | Mock interview setup | `interview/InterviewSetup.jsx` |
| 9 | Mock interview chatbot | `interview/InterviewChat.jsx` |
| 10 | Interview results | `interview/InterviewResults.jsx` |
| 11 | Career guidance | `career/CareerGuidance.jsx` |
| 12 | Job recommendations | `jobs/JobList.jsx`, `jobs/JobDetail.jsx` |
| 13 | Skill gap analysis | `jobs/SkillGap.jsx` |
| 14 | Learning roadmap | `career/Roadmaps.jsx`, `career/RoadmapView.jsx` |
| 15 | Admin dashboard | `admin/AdminDashboard.jsx` (+ `Users`, `UserDetail`, `Activity`, `AdminJobs`, `JobForm`, `Skills`) |
| 16 | My resumes (Resume Builder) | `builder/BuilderIndex.jsx` |
| 17 | Resume template selection | `builder/BuilderNew.jsx` |
| 18 | Multi-step resume editor + live preview + AI assistant | `builder/BuilderEdit.jsx` |
| 19 | AI Career Assistant (floating chat, all student pages) | `components/ChatWidget.jsx` |
| — | Not found | `NotFound.jsx` |

## 12. Future enhancements

* Integrate a licensed live job API (for example Adzuna or a university careers portal).
* Optional voice answers via speech-to-text, with transparent limits on what is measured.
* Email verification and password reset.
* A shared rate limiter (Redis) for multi-process deployments.
* Export interview reports to PDF.
* Embed a Unicode TTF font in builder PDFs to support non-Latin scripts such as Urdu.
