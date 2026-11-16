# CareerAI — Project Documentation

**Course:** Web Technologies (semester project)
**Application:** CareerAI, an AI-powered career guidance, resume analysis and mock interview platform
**Stack:** Python 3 · Flask (Blueprints) · MySQL · SQLAlchemy · Bootstrap 5 · Chart.js · Google Gemini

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

CareerAI is a server-rendered Flask application using the **application-factory** and **Blueprint**
patterns. Business logic lives in a **service layer**; all AI traffic goes through one module.

```mermaid
flowchart LR
    Browser["Browser<br/>HTML · Bootstrap · JS · Chart.js"] -- "HTTPS (forms + JSON with CSRF)" --> Flask
    subgraph Flask["Flask application (app/)"]
        BP["Blueprints<br/>auth · dashboard · resume · interview<br/>career · jobs · admin"]
        SVC["Services<br/>ai_service · resume_service<br/>recommendation_service"]
        ORM["SQLAlchemy models"]
        BP --> SVC
        BP --> ORM
        SVC --> ORM
    end
    ORM -- PyMySQL --> MySQL[("MySQL<br/>careerai_db")]
    SVC -- "google-genai SDK<br/>(server-side API key)" --> Gemini["Google Gemini API"]
    SVC --> Files[("uploads/resumes<br/>private files")]
```

| Layer | Responsibility | Files |
|-------|----------------|-------|
| Presentation | Jinja2 templates, CSS, JS | `app/templates`, `app/static` |
| Routing / controllers | Blueprints, request validation, authorization | `app/*/routes.py`, `app/forms.py`, `app/decorators.py` |
| Services | AI calls, file handling, matching algorithm | `app/services/*.py` |
| Data | ORM models, relationships, constraints | `app/models/__init__.py` |
| Configuration | Environment-based settings | `config.py`, `.env` |

### Blueprints and main routes

| Blueprint | Prefix | Routes |
|-----------|--------|--------|
| `dashboard` | `/` | `/` landing, `/dashboard`, `/profile`, `/profile/skills`, `/profile/skills/<id>/delete` |
| `auth` | `/auth` | `/register`, `/login`, `/logout` (POST) |
| `resume` | `/resume` | `/` upload + history, `/<id>` results, `/<id>/analyze`, `/<id>/import-skills`, `/<id>/download`, `/<id>/delete` |
| `interview` | `/interview` | `/` setup + history, `/<id>/chat`, `/<id>/answer` (JSON API), `/<id>/finalize`, `/<id>/results`, `/<id>/delete` |
| `career` | `/career` | `/` guidance, `/roadmaps`, `/roadmaps/<id>`, `/roadmaps/items/<id>/toggle` (JSON), `/roadmaps/<id>/delete` |
| `jobs` | `/jobs` | `/` matches (search/filter), `/<id>` detail, `/skill-gap` |
| `builder` | `/builder` | `/` my resumes, `/new` template selection, `/<id>/edit` editor, `/<id>/save` (JSON), `/<id>/ai/improve` (JSON), `/<id>/ai/skills` (JSON), `/<id>/pdf`, `/<id>/download`, `/<id>/duplicate`, `/<id>/delete`, `/<id>/analyze` |
| `admin` | `/admin` | `/` statistics, `/users`, `/users/<id>`, `/users/<id>/toggle`, `/users/<id>/delete`, `/activity`, `/jobs`, `/jobs/new`, `/jobs/<id>/edit`, `/jobs/<id>/toggle`, `/jobs/<id>/delete`, `/skills`, `/skills/<id>/category`, `/skills/<id>/delete` |

## 3. Use case diagram

```mermaid
flowchart LR
    Student(["👤 Student"])
    Admin(["🛡️ Administrator"])
    Gemini(["🤖 Google Gemini<br/>(external system)"])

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
| Pre-condition | Gemini API key configured |
| Main flow | 1. Student enters a job role, difficulty (Easy/Medium/Hard) and number of questions. 2. System asks Gemini for question 1 and saves the interview. 3. Chat page shows the question. 4. Student types an answer. 5. System sends the conversation context + answer to Gemini, receives 5 criterion scores, feedback and the next question, and saves the answer, evaluation and next question. 6. Steps 4–5 repeat. 7. After the last answer, the system computes final scores from the saved per-answer scores and asks Gemini for a written report. 8. Results page shows score, breakdown, strengths, weaknesses, areas to improve, study topics, summary and the full Q&A review. |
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
    P -- "prompts with resume text,<br/>answers, profile (JSON requested)" --> G["Google Gemini"]
    G -- "structured JSON results" --> P
```

### Level 1

```mermaid
flowchart TB
    S["Student"]
    A["Administrator"]
    G["Google Gemini"]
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
tables `resume_templates`, `generated_resumes` and `resume_sections`. The full DDL is in [`database/careerai.sql`](../database/careerai.sql), generated from the
SQLAlchemy models.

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

## 6. AI integration design (`app/services/ai_service.py`)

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

Gemini supplies the five criterion scores per answer. The weighted score and the interview totals are
computed by CareerAI from the values stored in MySQL, so they are reproducible.

## 7. AI Resume Builder

**Flow:** My Resumes → choose a template (optionally prefilled with the student's own profile data and
skills) → 8-step editor (Template · Personal · Education · Experience · Skills · Projects · Certifications ·
Finish) with a live preview → AI writing assistant → Download PDF / Analyse with AI.

| Part | Design |
|------|--------|
| Storage | Personal fields live in `generated_resumes`; each education, job, skill, project or certification is a `resume_sections` row (`section_type`, `position`, JSON `data`). Saving replaces the sections atomically. |
| Validation | `resume_builder_service.clean_payload` checks every field server-side: required fields, maximum lengths, email format, `http(s)` URLs only (blocks `javascript:` links), `YYYY-MM` dates, end ≥ start, allowed categories and levels, and at most 25 entries per section. Entries that are completely empty are ignored. Nothing is saved unless the whole document is valid. |
| Live preview | `static/js/builder.js` keeps the resume as one JS object, renders the preview on every keystroke (all text HTML-escaped), and autosaves 2.5 s after the last change, plus on step change and before download or analysis. |
| Templates | `resume_templates` rows; HTML styles in `css/resume-preview.css` mirror the ReportLab styles in `pdf_service.py`. The ATS template uses no tables, colours or graphics. |
| PDF | ReportLab *platypus* flowables: paragraphs wrap, long words are split, sections flow onto further pages (numbered from page 2), and headings are kept with their content. Files are stored under random names in `uploads/generated/` and are only served to their owner. Regenerating replaces the old file. A "PDF outdated" badge appears when the content changes after generation. |
| AI assistant | *Improve wording* and *Fix grammar* on the summary, responsibilities, achievements and project descriptions; *Suggest skills from my resume*. Prompts forbid inventing employers, degrees, dates, certifications, achievements or numbers. Suggestions appear beside the field with **Accept / Discard** and are never applied automatically. Any number in a suggestion that does not appear in the user's own text is flagged. Skill suggestions must cite evidence from the resume. |
| Analyzer integration | *Analyse with AI* generates the PDF, copies it into the analyzer's storage, extracts its text (so ATS readability is checked too) and runs the normal resume analysis. The analysis page links back to the editor, and the editor shows the latest improvements, weaknesses and expected skills. Re-analysing reuses the same analyzer record, so scores form a history. |

## 8. Job matching algorithm (`recommendation_service.py`)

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
| Password theft | Werkzeug scrypt hashing; strength rule (8+ chars, letters + digits) |
| Password guessing | Login throttling per (email, IP): 5 failures → 15-minute lock, reset on success |
| Script injection (defence in depth) | Content-Security-Policy with a per-request nonce, `object-src 'none'`, `frame-ancestors 'none'`; no inline event handlers |
| Prompt injection | User text wrapped in `<<<X_START>>>…<<<X_END>>>` blocks; delimiter sequences inside the text are neutralised so it cannot close the block |
| Stolen session / cookie | Session id = user id + password-hash fingerprint: a password change invalidates all other sessions and remember-me cookies; HttpOnly + SameSite=Lax cookies |
| CSRF | Flask-WTF CSRFProtect on all POSTs; `X-CSRFToken` header for fetch() |
| SQL injection | SQLAlchemy ORM / bound parameters only |
| Broken access control | `login_required`, `admin_required`, `student_required`; `get_owned_or_404` ownership checks on every user record |
| Unsafe resume-builder input | Server-side validation of every field; `http(s)`-only URLs; preview text escaped in JS; PDF text XML-escaped before ReportLab markup |
| Malicious uploads | extension whitelist, magic-byte check, 5 MB `MAX_CONTENT_LENGTH`, `secure_filename`, random UUID storage names, files outside `static/`, owner-only download |
| Session hijacking | HttpOnly, SameSite=Lax, Secure (configurable), `session_protection="strong"`, 8-hour lifetime |
| Open redirect | `next` restricted to relative paths (no `//`, backslashes or control characters); Referer redirects only to the same host |
| Clickjacking / MIME sniffing | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` |
| Secret leakage | All secrets in `.env` (git-ignored); API key used only server-side |
| XSS | Jinja2 auto-escaping; chat JS escapes all AI/user text before inserting HTML |
| Information leakage | Custom error pages; 404 for other users' records; admins cannot read resume text or answer content |

## 10. UI/UX design

* **"Ink & Ivory" design system**, designed in Claude Design (landing page and dashboard screens), then
  implemented in `static/css/style.css`:
  * Colours: warm ivory page (`#f9f6f0`), deep ink-navy text and primary buttons (`#151e2f`), one emerald accent
    (`#1f6a4f`) and muted amber/rose/sky for status. Every text colour is at least 4.5:1 against every surface
    (WCAG AA); a test computes these ratios from the stylesheet.
  * Type: *Instrument Serif* for page titles, greetings and key numbers; *Geist* for interface text.
  * Components: deep-ink sidebar with a gold active marker, hairline-bordered cards instead of heavy shadows,
    pill buttons, a hairline-divided stats strip on the dashboard, and an editorial landing page with a numbered
    feature grid. Charts use ink for the series and emerald for the latest value.
  * Motion: one staggered entrance on public pages, switched off for users who prefer reduced motion.
  * The stylesheet keeps the existing class names, so all 27 pages adopted the design without markup rewrites.
  * Offline-ready: all front-end libraries and fonts are self-hosted in `static/vendor/` (Bootstrap 5.3.3,
    Bootstrap Icons 1.11.3, Chart.js 4.4.1, Geist and Instrument Serif under the SIL Open Font License), so the
    Content-Security-Policy allows only the app's own origin.
  * Accessibility: one `<h1>` and one `<main>` landmark per page, no skipped heading levels, a visible focus
    ring on every control, and WCAG AA contrast including form-validation colours.
* One shared `base.html`; `layout_app.html` adds the sidebar for logged-in pages; public pages use their own hero/auth layouts.
* Responsive: the sidebar collapses into an off-canvas menu below 992 px; grids reflow to one column on phones.
* Feedback: loading overlay during AI calls, flash messages, empty states with next-step buttons, confirmation before deletes.
* Charts (Chart.js): interview score trend, resume score history, skills by category, resume section radar,
  interview criteria radar, skill gap doughnut, admin registrations, difficulty split and score distribution.

## 11. Page inventory

| # | Page | Template |
|---|------|----------|
| 1 | Landing | `landing.html` |
| 2 | Registration | `auth/register.html` |
| 3 | Login | `auth/login.html` |
| 4 | Student dashboard | `dashboard/index.html` |
| 5 | Profile | `dashboard/profile.html` |
| 6 | Resume upload | `resume/upload.html` |
| 7 | Resume analysis results | `resume/result.html` |
| 8 | Mock interview setup | `interview/setup.html` |
| 9 | Mock interview chatbot | `interview/chat.html` + `static/js/interview.js` |
| 10 | Interview results | `interview/result.html` |
| 11 | Career guidance | `career/guidance.html` |
| 12 | Job recommendations | `jobs/list.html`, `jobs/detail.html` |
| 13 | Skill gap analysis | `jobs/skill_gap.html` |
| 14 | Learning roadmap | `career/roadmaps.html`, `career/roadmap_view.html` |
| 15 | Admin dashboard | `admin/dashboard.html` (+ users, user detail, activity, jobs, job form, skills) |
| 16 | My resumes (Resume Builder) | `builder/index.html` |
| 17 | Resume template selection | `builder/new.html` |
| 18 | Multi-step resume editor + live preview + AI assistant | `builder/edit.html` + `static/js/builder.js` |

## 12. Future enhancements

* Integrate a licensed live job API (for example Adzuna or a university careers portal).
* Optional voice answers via speech-to-text, with transparent limits on what is measured.
* Email verification and password reset.
* A shared rate limiter (Redis) for multi-process deployments.
* Export interview reports to PDF.
* Embed a Unicode TTF font in builder PDFs to support non-Latin scripts such as Urdu.
