# CareerAI — Test Report

## Current version: React frontend + Express REST API (7 December 2026)

The application was split into a **React single-page frontend** (`frontend/`, Vite) and a **Node.js / Express REST API**
(`backend/`) that only exchanges JSON. Features, database tables, validation rules and the dark design are unchanged.
Everything in this section was actually executed.

**Command:** `npm test` (Node's built-in test runner + Supertest against the `/api` endpoints, in-memory SQLite, local fake AI client)
**Result:** ✅ **68 tests passed, 0 failed** (18 suites)

| Suite | Tests | What is covered |
|-------|-------|-----------------|
| `auth.test.js` | 11 | Werkzeug-compatible password hashes; `GET /api/auth/me` session state and CSRF token; registration (201) with 422 field errors and duplicate email; login/logout, wrong password (401); login throttling (429); deactivated accounts (403 on login, 401 afterwards); password change signs out other sessions; admin flag in the session; already-logged-in users get 409 |
| `features.test.js` | 18 | Dashboard JSON; profile update with 422 field errors; add/update/remove skills; PDF **and DOCX** upload → AI analysis → import skills → download → delete (raw resume text is never sent to the browser); wrong type, fake PDF (422) and >5 MB (413); AI failure returns a warning, never a fake result, and retry gives 503; full mock interview with weighted scores and final report; stale/empty/too-long answers; finishing early; career recommendations; roadmap generation, toggle and delete; job ranking, search, detail, skill gap, hidden jobs 404; Resume Builder create → save (422 with messages) → AI improve/skills → PDF → download → duplicate → analyse → delete; prefilled resume saves; other students' records (resumes, interviews, built resumes, roadmaps) return 404 |
| `admin_security.test.js` | 14 | Every admin endpoint; statistics and charts; pagination metadata; activate/deactivate/delete students; admins protected (403); job CRUD with skills and 422 validation; skills add/duplicate/rename/move/delete; role separation; CSRF required on POST, DELETE, JSON and multipart requests (`X-CSRF-Token`), and multipart bodies cannot skip it; odd bodies give 4xx, never 500; security headers, `script-src 'self'` CSP, HttpOnly/SameSite cookies; JSON 404/405; JSON 401 for anonymous calls; user text returned as data |
| `assistant.test.js` | 7 | AI Career Assistant: reply with links and suggestions; external or unknown links removed; profile included and message fenced in the prompt; history trimmed to 10 valid turns; empty and >1000-character messages give 422; AI failure gives 503 `retryable`; students only (401 anonymous, 403 admin) |
| `ai_service.test.js` | 18 | Unchanged (AI service unit tests) |

**Frontend build:** `npm run build` (Vite 8) completes without errors.

**Browser walk-through (headless Chrome, production build).** A script drove the built React app, served with `/api`
forwarded to a throwaway API instance (in-memory SQLite, seed data, the fake AI client, CSRF enabled). It failed on any
uncaught page error, console error or 5xx response.

| Flow | Result |
|------|--------|
| Public pages, 404 page, anonymous visit to `/dashboard` | ✅ Rendered; anonymous user sent to `/login?next=%2Fdashboard` |
| Every student page (10) | ✅ Rendered with data |
| Add skills, upload a DOCX resume, view analysis | ✅ |
| Mock interview: start, answer, finish early, results | ✅ |
| Career recommendations, roadmap from `?role=&skills=` prefill, tick a step (progress 50%) | ✅ |
| Job search, job detail, skill gap | ✅ |
| Resume Builder: create, type (live preview updates), autosave ("Saved at …"), AI *Improve wording* → Accept, add experience (*Current* disables *End*), suggest skills, analyse → analysis page | ✅ |
| Student opening `/admin`; admin opening `/dashboard` | ✅ 403 page with a working *Home* link |
| Log out | ✅ Back to `/login` (a bug where it went to `/login?next=…` was found and fixed) |
| Every admin page (9), job form prefill, create job, add skill | ✅ |

Validation errors (422) seen in the browser console during the run were intended: the script first submitted
forms with missing required fields. **Not re-run for this version:** the axe-core accessibility scan, a check against
the real OpenAI API, and a full page-by-page run against MySQL. Against the local MySQL database only the API start-up,
`GET /api/auth/me` and the Vite `/api` proxy were checked.

**Deep QA round (7 December 2026, React version)**

| Check | Result |
|-------|--------|
| ESLint (recommended + React + `react-hooks` rules) on all 47 frontend files | ✅ 0 errors, 0 warnings (a planted hooks violation was caught, so the rules were active) |
| 23 API edge-case probes: tampered session cookie, 6 MB JSON body, 5 MB+ upload, wrong methods, huge/negative/decimal ids, odd search text, HTML in input, wrong JSON types, mass assignment of `role`/`email`, missing CSRF header, new CSRF token after logout | ✅ 23/23, every response JSON, no 5xx |
| Production serving (`npm start` with the built app, live MySQL, read-only requests) | ✅ Deep links return the app, CSP has no inline scripts, unknown `/api` paths and missing `/assets` files return JSON 404 |
| Mobile viewport (390 px): 3 public and 15 student pages, plus the off-canvas menu | ✅ No horizontal overflow; menu opens, navigates and closes |

| Problem found | Severity | Fix |
|---------------|----------|-----|
| Fast filter changes could let an older, slower response overwrite newer results | Low | `useApi` ignores responses from superseded requests |
| A message shown on one page (for example "Added Kotlin") reappeared on the next page the user opened | Low | Only messages created just before a navigation are carried to the next page |
| Links such as `/profile#skills` opened the top of the page; once fixed, the section heading sat under the sticky top bar | Low | The layout scrolls to the section after its data loads; `scroll-margin-top` keeps it below the bar |
| Built JS/CSS were re-downloaded on every visit, and a missing `/assets/*.js` returned the HTML page | Low | Hashed assets are cached for a year (`immutable`), `index.html` is `no-cache`, missing assets give 404 |
| The login page's `?next=` check did not reject control characters (React Router already made this harmless) | Low (hardening) | Control characters are rejected |

**Known limitation:** if a session expires while the Resume Builder has unsaved edits, the user is sent to the login page
and the edits typed since the last autosave (at most about 2.5 seconds) are lost.

**AI Career Assistant (corner chatbot), browser check (headless Chrome, production build, fake AI client)**

20 of 20 checks passed, with no page or console errors:

* The chat button shows on student pages. It is hidden on the mock interview chat page and is not shown to admins.
* Opening the panel focuses the input and shows 4 starter questions.
* A reply renders its bullet list. Only whitelisted in-app links are shown; an external link in the AI reply was dropped.
* Follow-up suggestion chips appear after a reply.
* Enter sends the message. HTML typed by the user is shown as text and never runs.
* Earlier turns are sent as history.
* A page link navigates inside the app.
* The conversation survives navigation and a page reload.
* Escape closes the panel and returns focus to the chat button.
* An AI failure shows "Try again", and the retry does not duplicate the question.
* "New conversation" clears the chat.
* On a 390 px screen the panel fits, and a page link closes it.
* Logout removes the stored conversation.

**Not checked:** replies from the real OpenAI or Gemini API. Their quality depends on the provider. The validation in
code (whitelisted links, length limits) applies to every reply.

---

## Previous version: Node.js / Express backend with server-rendered pages (6–7 December 2026)

The backend was rewritten from Python/Flask to **Node.js (Express 5)**. Pages, routes, forms, messages, database
tables and the design are unchanged. Everything below in this section was actually executed.

**Environment:** Windows 11 · Node.js 20.20.0 · npm 10.8.2 · Express 5.3 · Sequelize 6.37 · MariaDB (live `careerai_db`)
**Command:** `npm test` (Node's built-in test runner + Supertest, in-memory SQLite, local fake AI client)
**Result:** ✅ **59 tests passed, 0 failed** (16 suites)

| Suite | Tests | What is covered |
|-------|-------|-----------------|
| `auth.test.js` | 10 | Werkzeug-compatible password hashes (old accounts keep working), registration validation and duplicate email, login/logout, login throttling (429), open-redirect protection on `?next=`, deactivated accounts, password change signs out other sessions, admin redirect |
| `features.test.js` | 16 | Profile and skills; PDF **and DOCX** upload → text extraction → AI analysis → import skills → download → delete; wrong type, fake PDF and >5 MB (413) rejected; AI failure shown as an error, never a fake result; full mock interview over the JSON API with weighted scores and final report; stale/empty/too-long answers; finishing early; career recommendations; roadmap generation, progress toggle, delete; job ranking, search, skill gap, hidden jobs 404; Resume Builder create → save (with validation) → AI improve/skills → PDF → download → duplicate → analyse → delete; a resume prefilled from a partly-completed profile can be autosaved; other students' records return 404 |
| `admin_security.test.js` | 14 | Every admin page; pagination; activate/deactivate/delete students; admins protected; job CRUD with skills; skills and categories; role separation (403); CSRF required on forms, JSON (`X-CSRFToken`) and multipart uploads, and multipart bodies cannot skip the check on non-upload routes; odd request bodies (text/plain, malformed JSON, wrong or repeated file fields, NUL characters) give 4xx, never 500; security headers, CSP nonce on every inline script, HttpOnly/SameSite cookies; 404/405; JSON 401 for expired sessions; user text is HTML-escaped |
| `ai_service.test.js` | 18 | JSON parsing and validation/clamping; one retry on malformed JSON, then a clear error; empty results are errors; weighted interview score; untrusted-text fencing; OpenAI JSON mode, refusals, truncation, SDK error translation, missing keys; Gemini provider; per-user rate limit; flagging numbers the AI added |

**Additional checks executed against the live system**

| Check | Result |
|-------|--------|
| Side-by-side comparison: the same 31 pages rendered by the old Flask server and the new Node.js server for the same users and data on the live MariaDB database | All pages returned the same status codes. The remaining HTML differences are only formatting (JSON spacing, `%2C` vs `,` in links) and the order of records with identical timestamps. |
| Real OpenAI through the Node.js server: start a mock interview and submit an answer | ✅ Real first question generated, answer evaluated (score 61), follow-up question generated |
| Headless Chrome sweep of every public, student and admin page (60 page loads, desktop 1440 px and mobile 390 px) with axe-core, plus a reduced-motion pass | ✅ No JavaScript errors, no CSP violations, no accessibility violations (one colour-contrast issue on the Resume Builder step tabs was found and fixed) |
| `npm run init-db` / `npm run seed-db` on the existing database | ✅ Safe to repeat: no tables altered, no duplicate demo data |

**Deep QA round (7 December 2026)**

Executed after the rewrite: hand-written attack probes, an automated fuzzer that sent unusual input to every route
(no 5xx responses at the end), session-expiry checks, a concurrency test on MariaDB, and a full browser end-to-end
run in real Chrome against the live server with the real OpenAI API.

| Problem found | Severity | Fix | Regression test |
|---------------|----------|-----|-----------------|
| A `multipart/form-data` POST skipped the CSRF check on every route that does not accept a file upload (for example the admin "delete user" action) | **Critical** | Multipart requests are now checked after parsing on upload routes, and on every other route they need the `X-CSRFToken` header or get 400 | `multipart requests cannot skip the CSRF check on non-upload routes` |
| `text/plain` bodies, a missing/duplicated upload field and NUL characters in input caused 500 errors | Medium | Empty body default, multer errors mapped to 400, NUL characters stripped from form, JSON and query input | `odd request bodies give 4xx, never 500` |
| Answering a question while the same interview was being finished in another tab gave a 500 | Low | Constraint errors from that race are caught and shown as a normal message | covered by the interview tests; race checked on MariaDB (200 / 409 / 409) |
| A Resume Builder resume prefilled from a profile with an institution but no education level could never be autosaved ("Not saved") | Medium (also present in the Flask version) | Education is only prefilled when both fields exist | `resume builder prefill` |
| Several pages still said "with Gemini" when OpenAI is the provider | Low | Pages show the configured provider | — |
| If port 5000 was already in use, `npm start` printed "CareerAI running" and then exited silently (Express 5 passes listen errors to the callback) | Low | Clear "Port 5000 is already in use" message and exit code 1 | checked manually |

**Browser end-to-end (real Chrome + real OpenAI, live MariaDB): ✅ 35 / 35 steps passed, no JavaScript console errors.**
Covered: register → profile → skills; PDF upload with real AI analysis and charts; import detected skills; mock
interview chat (answer, feedback, finish early, report); career recommendations; roadmap with progress toggle
persisted; Resume Builder (prefilled create, live preview, autosave, AI suggestion accepted, PDF downloaded and
checked as a real PDF, "Analyse with AI" hand-off and link back); dashboard charts; logout; admin dashboard charts,
user search, deactivate/reactivate, job create and delete, skill add and delete. The temporary QA accounts, job and
skill were deleted afterwards.

Other checks: a password hash created by the old Python version still logs in; sessions expire after 8 hours
(7 days with "remember me").

**Not verified:** the Node.js version has not been run against MySQL 8 itself (only MariaDB), and Gemini was not
called live in this round (its code path is covered by the automated tests with a fake client).

---

## Earlier version: Python / Flask (history)

The sections below record the tests of the earlier Python/Flask implementation. They are kept for the project
history; the Python code and its pytest suite were replaced by the Node.js version above.

**Date executed (Python version):** 13 November 2026
**Environment:** Windows 11 · Python 3.13.7 · pytest 9.2.0 · Flask 3.1.3 · SQLAlchemy 2.1.8
**Command:** `pytest -v`
**Result:** ✅ **176 passed, 0 failed** (≈90 s)

## 1. Test approach

| Aspect | Approach |
|--------|----------|
| Framework | pytest with Flask's test client (full HTTP request → route → database → template) |
| Database | In-memory SQLite created fresh for every test, seeded with the real demo data. The SQLAlchemy models are database-portable; foreign keys are enforced (`PRAGMA foreign_keys=ON`) so cascade behaviour is tested. |
| AI | Feature tests replace the six Gemini-backed functions with deterministic fakes **in the test suite only**. `test_ai_service.py` tests the real parsing, validation, retry, error translation and rate limiting by feeding the service fake SDK responses. |
| CSRF | Disabled for most tests for convenience; `test_csrf_enforced_when_enabled` checks that it is enforced in normal configuration. |
| Files | Real DOCX files (python-docx) and real PDF files (generated byte by byte) are uploaded and extracted. |

## 2. Results by requirement

| Requirement (spec §11) | Test(s) | Result |
|------------------------|---------|--------|
| User registration and login | `test_register_creates_student_and_logs_in`, `test_login_and_logout` | ✅ Pass |
| Invalid password handling | `test_login_with_wrong_password_fails`, `test_register_rejects_weak_password`, `test_register_rejects_mismatched_passwords` | ✅ Pass |
| Duplicate email prevention | `test_register_email_is_case_insensitive_and_unique`, `test_unique_email` | ✅ Pass |
| Unauthorized page access | `test_protected_pages_redirect_anonymous_users`, `test_student_cannot_access_admin`, `test_admin_cannot_use_student_tools`, `test_other_users_cannot_access_resume`, `test_other_user_cannot_access_interview`, `test_roadmap_privacy`, `test_cannot_delete_another_users_skill` | ✅ Pass |
| Resume upload | `test_upload_docx_and_ai_analysis_saved`, `test_upload_pdf`, `test_download_and_delete_own_resume` | ✅ Pass |
| Invalid file rejection | `test_rejects_invalid_extension`, `test_rejects_file_with_fake_extension`, `test_rejects_oversized_file`, `test_rejects_empty_resume_text` | ✅ Pass |
| Resume text extraction | `test_docx_text_extraction`, `test_pdf_text_extraction` | ✅ Pass |
| AI resume analysis | `test_upload_docx_and_ai_analysis_saved`, `test_resume_analysis_validation_and_clamping`, `test_ai_failure_keeps_resume_and_allows_retry`, `test_import_detected_skills` | ✅ Pass |
| Interview question generation | `test_start_interview_generates_first_question`, `test_start_failure_creates_nothing`, `test_invalid_then_valid_json_succeeds` | ✅ Pass |
| Interview answer submission | `test_full_interview_flow_and_scoring`, `test_answer_with_stale_question_id_rejected`, `test_empty_answer_rejected`, `test_ai_failure_on_answer_saves_nothing` | ✅ Pass |
| Interview scoring | `test_weighted_score_formula`, `test_evaluate_answer_computes_weighted_score`, `test_full_interview_flow_and_scoring`, `test_report_failure_then_retry`, `test_finish_early` | ✅ Pass |
| Career recommendations | `test_career_recommendations_saved`, `test_career_requires_fields`, `test_empty_career_list_is_error` | ✅ Pass |
| Job matching | `test_match_algorithm_weights`, `test_normalize_aliases`, `test_jobs_page_ranks_by_match`, `test_jobs_search_and_filters`, `test_inactive_jobs_hidden` | ✅ Pass |
| Skill gap calculation | `test_skill_gap_analysis`, `test_compare_skill_lists` | ✅ Pass |
| Learning roadmap | `test_roadmap_generation_and_progress`, `test_roadmap_validation` | ✅ Pass |
| Admin permissions | `test_student_cannot_access_admin`, `test_admin_pages_render`, `test_toggle_and_delete_student`, `test_admin_cannot_delete_admin`, `test_create_edit_delete_job`, `test_skills_and_categories`, `test_delete_skill_cascades` | ✅ Pass |
| Resume Builder (additional module) | 42 tests in `test_builder.py`: see the table below | ✅ Pass |
| Database persistence | `test_deleting_user_cascades`, `test_unique_user_skill`, `test_seed_data_loaded`, `test_seed_is_idempotent`, plus every feature test asserting rows in the database | ✅ Pass |

## 3. Full test list (176 tests)

| File | Tests |
|------|-------|
| `test_auth.py` (18) | landing page public · register creates student and logs in · email case-insensitive & unique · rejects weak password · rejects mismatched passwords · wrong password fails · login and logout · logout requires POST · deactivated user cannot log in · anonymous users redirected from 9 protected pages · student blocked from 6 admin pages (403) · admin blocked from student tools · open-redirect blocked on `?next=` · profile update and skills (alias matching) · cannot delete another user's skill · change password · security headers · CSRF enforced |
| `test_resume.py` (13) | DOCX extraction · PDF extraction · DOCX upload + analysis saved (filename sanitised, random storage name) · PDF upload · invalid extension · fake `.pdf` (wrong magic bytes) · >5 MB rejected (413) · near-empty text rejected · AI failure keeps resume, saves no analysis, retry works · import detected skills · other user gets 404 on view/download/analyse/delete/import · download + delete removes file and rows · fixture sanity |
| `test_interview.py` (11) | first question generated · AI failure at start creates nothing · full 3-question flow with scoring, report and stored context · weighted formula · stale question id → 409 · empty answer → 400 · AI failure on answer saves nothing (503, retryable) · report failure → *awaiting_report* → retry completes · finish early · other user gets 404 everywhere · history and delete (cascade) |
| `test_career_jobs.py` (12) | weighted match algorithm · alias normalisation · skill list comparison · jobs ranked by match with Sample label · search/location/type filters · inactive jobs hidden · skill gap page with verified resources · career recommendations saved + profile updated + resources · required fields validated · roadmap generation, verified/search resources, progress toggling · roadmap privacy · dashboard shows real data |
| `test_admin.py` (8) | statistics page · all admin pages render · student search · deactivate + delete student · admin cannot delete admin · job create/edit/toggle/delete with skill dedup · skills add, duplicate prevention, category rename/move · skill delete cascades |
| `test_ai_service.py` (13) | JSON parsing with code fences · missing API key → clear non-retryable error · placeholder key rejected · validation & clamping (scores, lists, roles) + prompt delimiters · malformed JSON retried then error · retry succeeds · SDK 503/429 translated · timeout translated · weighted score + conversation context in prompt · final answer has no next question · roadmap week clamping · empty career list → error · per-user rate limit |
| `test_builder.py` (42) | 5 templates seeded · template selection + create · unknown template rejected · prefill uses only profile data (nothing invented) · all sections saved in order · sections replaced, empty entries dropped · **10 validation cases** (missing name, bad email, `javascript:` URL, unknown template, too long, missing project title, end before start, bad date format, bad category, >25 entries), each leaving the stored data unchanged · non-JSON rejected · **PDF for each of the 5 templates** with all content present · multi-page PDF (25 jobs → ≥4 pages, every entry present, 240-char word wrapped, page numbers) · markup escaped + unsupported characters reported · generate/download/stale/regenerate (old file removed) · list/duplicate/delete (file removed) · other user gets 404 on all 9 endpoints · admin blocked · deleting a user removes built resumes and PDFs · AI improve returns suggestion · 4 AI input-validation cases · AI failure reported · skill suggestions exclude existing skills · new-number (fabrication) detection · prompt contains no-fabrication rules + delimiters · analyse → real PDF text → analysis → links both ways → re-analyse keeps history · analysis AI failure keeps resume · builder pages and links resolve · editor state round-trips unchanged |
| `test_qa_sweeps.py` (6) | Generated from the URL map, so new routes are covered automatically: every private route requires login (53 route/method pairs) · every POST route rejects missing CSRF tokens (form + JSON) · students get 403 on all admin routes · admins get 403 on all student tools · a second student gets 404 on all 24 routes that take another student's record id · every page has unique element ids, CSRF tokens in every POST form and no leaked template syntax |
| `test_qa_regressions_5.py` (7) | Design QA (see §10): bundled Bootstrap matches the official SRI hashes, every vendor file and font exists, no page loads anything from the internet and the CSP allows only the app itself, one `<h1>` and `<main>` per page with no skipped heading levels, accessible validation colours, and a working "Go back" button |
| `test_qa_regressions_4.py` (8) | Fourth QA pass (see §9): blocked/truncated Gemini output, prompt-delimiter neutralisation, CSP header and nonces, accessibility fixes |
| `test_qa_regressions_3.py` (4) | Third QA pass (see §8): list pages use a constant number of SQL queries however much history a user has (N+1 guard), local-time `<time>` markup, CLI password rule |
| `test_qa_regressions_2.py` (7) | One test per defect fixed in the second QA pass (see §7) |
| `test_qa_regressions.py` (15) | One test per defect fixed in the QA pass (see §6), plus a fuzz test that feeds 1,800 malformed AI responses to all 8 validators |
| `test_models.py` (8) | seed data loaded · seeding idempotent · unique email · unique user skill · deleting user cascades to resumes/analyses/interviews/questions/answers · profile completion % · password hashing · roles |
| `test_pages_smoke.py` (4) | public pages contain CSRF meta tag · custom 404 page · every student page renders with realistic data and **every internal link on each page resolves** · every admin page and its links resolve |

## 4. Additional manual verification (executed)

| Check | How | Result |
|-------|-----|--------|
| CLI `init-db`, `create-admin` | Ran against a SQLite file database | ✅ Tables created; seeded 48 skills, 12 jobs, 31 resources; admin created. Invalid admin emails (e.g. `.local`) are rejected. |
| Live server end-to-end | `python app.py`, then curl with cookies and CSRF tokens: register → 8 student pages → admin login → 5 admin pages → static files | ✅ All 200; student → `/admin/` 403; admin → `/resume/` 403 |
| AI not configured | Started an interview with no `GEMINI_API_KEY` | ✅ Clear message "The AI service is not configured…", no data created |
| CSRF on JSON API | POST to the roadmap toggle without `X-CSRFToken` | ✅ Rejected with a JSON error |
| UI rendering | Headless Chrome screenshots of landing, dashboard and interview results at 1440 px and mobile widths | ✅ Layout and charts render; fixed a badge overflow and a clipped chart legend found this way |
| Resume Builder PDFs | Rendered sample PDFs in four templates to images and inspected them | ✅ Layout correct; fixed a 6 pt overflow of title rows and the Creative header band found this way |
| Resume Builder editor (real browser) | Injected an interaction script into the editor page in headless Chrome: typing, adding/removing/reordering entries, changing skill type, switching template, step navigation, "current" checkbox | ✅ All 11 checks passed, including HTML escaping in the live preview |
| SQL schema | `scripts/generate_sql.py` compiled the DDL with SQLAlchemy's MySQL dialect | ✅ 17 tables with PKs, FKs (CASCADE / SET NULL / RESTRICT), UNIQUE constraints, indexes, JSON/LONGTEXT columns; 178 seed INSERTs |

## 5. Not verified in this environment (honest disclosure)

| Item | Reason | How to verify |
|------|--------|---------------|
| Running against **MySQL 8 itself** | Verified on a live **MariaDB 13.0.2** server instead (MySQL-compatible; see §11): SQL import, all 176 tests and an end-to-end run all passed. MySQL 8 itself has not been run | Import `database/careerai.sql` (or `flask --app app init-db`), then run the manual checklist below |
| **Real Gemini API responses** | No API key was available during development | Add `GEMINI_API_KEY` to `.env`, upload a resume and complete one interview |

### Manual checklist for the final demo (run once MySQL and Gemini are configured)

| # | Step | Expected |
|---|------|----------|
| M1 | Register a new student | Redirect to profile; row in `users` |
| M2 | Upload a PDF resume | Score, sections, strengths etc. shown; rows in `resumes` and `resume_analyses` |
| M3 | Start a Medium interview with 3 questions and answer all three | Feedback after each answer; results page with report; rows in `interviews`, `interview_questions`, `interview_answers` |
| M4 | Career guidance | 4–5 careers with reasons; rows in `career_recommendations` |
| M5 | Skill gap → Generate roadmap → tick a step | Progress % updates and persists after reload |
| M6 | Log in as admin | Statistics reflect M1–M5 |
| M7 | Stop the network and submit an interview answer | Clear error message; the answer can be resubmitted |
| M8 | Resume Builder: create a resume, use *Improve wording* on the summary, accept it, download the PDF, then *Analyse with AI* | Suggestion contains no invented facts; PDF opens; analysis page links back to the editor |

## 6. Deep QA pass (13 November 2026)

**Method:** systematic sweeps over every route; browser checks of 27 pages at 1440 px and 500 px for
JavaScript errors and horizontal overflow (54 page loads); targeted probes; code review of security,
concurrency and MySQL-specific behaviour; fuzzing of the AI response validators. Every defect below was
reproduced first, then fixed, then covered by a regression test.

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 1 | No brute-force protection: unlimited password guesses | High (security) | Login throttle per (email, IP) |
| 2 | AI validators let `Infinity` scores (`OverflowError`) and non-object roadmap stages (`AttributeError`) escape → HTTP 500 | Medium | Finite-number check, type check, and any validator exception treated as "invalid AI output" (retry/error message) |
| 3 | Session expiry during the chat/editor: JSON calls got an HTML login redirect → "request failed (200)" | Medium | JSON 401 "session expired" for API calls |
| 4 | Same interview question answered in two tabs → database integrity error → HTTP 500 | Medium | 409 with a clear message; the guard also covers autoflush |
| 5 | Upload filenames over 255 characters would fail on MySQL (`VARCHAR(255)`); SQLite hid it | Medium (MySQL only) | Names truncated, extension kept |
| 6 | Builder autosave race: edits typed during an in-flight save could stay unsaved with no leave-page warning | Medium | Revision-based saving (verified in Chrome with a slow mock server) |
| 7 | "Finish interview early" → Cancel left the loading overlay stuck; Back button restored a stuck overlay | Medium (UX) | Confirm handled first; `pageshow` resets the overlay (verified in Chrome) |
| 8 | AI forms could be double-submitted (buttons without `type` were not disabled) | Low | All submit buttons disabled while waiting |
| 9 | MySQL `DATETIME` rounds to seconds, so the "PDF outdated" badge could miss an edit in the same second | Low (MySQL only) | `DATETIME(6)` for the two builder timestamps |
| 10 | Duplicate `id="csrf_token"` elements (invalid HTML) on 5 pages | Low | Plain hidden inputs without ids |
| 11 | Landing page scrolled sideways on phones (Bootstrap `g-5` gutter) | Low | Responsive gutter `g-4 g-lg-5` |
| 12 | Redirects followed the Referer header without checking it was on-site | Low (security hardening) | `safe_referrer` helper |
| 13 | "PDF generated" flash appeared later on an unrelated page after a download | Low | No success flash on the download path |
| 14 | Analysing an almost empty built resume said "scanned resumes are not supported" | Low | Specific "needs more content" message |
| 15 | HTTP 405 showed Werkzeug's plain page | Low | Custom error page |
| 16 | Duplicate-email race at registration → 500; production started without a `SECRET_KEY` | Low | Handled with a message; startup check |

**Verified as not a defect:** backslash `?next=` values are percent-encoded by Werkzeug and stay on-site
(still hardened); prefixed form CSRF tokens (`skill-csrf_token`) are accepted by Flask-WTF (proven end-to-end
with CSRF on); deleting an analyzer record linked to a built resume is handled correctly (`SET NULL`).

**Known limitations (not fixed, by design or out of scope):** the login throttle and AI rate limiter are in
process memory (reset on restart, not shared between servers); form labels inside the builder's repeatable
entries were not linked to their inputs (fixed in §8); PDFs support Latin text only.

## 7. Second deep QA pass (13 November 2026)

**Method:** ~75 targeted edge-case probes through the Flask test client (malformed JSON bodies, non-string
values, odd query parameters, corrupt/empty/extension-less uploads, a 35-page PDF stress test with very long
words and non-Latin text in all 5 templates, admin self-actions, unusual Unicode); an audit of every form and
AI-derived value against its MySQL column length; a review of every `innerHTML` sink, `href` and embedded JSON
block for stored XSS; and a review of session and cookie handling.

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 17 | Changing the password did not sign out other devices: old sessions and 7-day remember-me cookies kept working | Medium (security) | Session id includes a fingerprint of the password hash; the changing device is re-issued a session |
| 18 | Regenerating or deleting a PDF while the old file was still open (e.g. mid-download on Windows) → `PermissionError` → HTTP 500 | Medium | File-delete errors are logged and never fail the request (both generated PDFs and uploads) |
| 19 | Skill names differing only by accents ("Café"/"Cafe", "ß"/"ss") were distinct in the app but duplicates under MySQL `utf8mb4_unicode_ci` → unique-index error (MySQL only) | Low | `normalize()` case- and accent-folds like the database collation |
| 20 | A JSON array/string body sent to the interview-answer or AI-improve endpoint → `AttributeError` → HTTP 500 | Low | Non-object bodies are treated as empty and rejected with a JSON error |
| 21 | Objects/arrays sent as builder text fields were saved as their Python text (`"{'x': 1}"`) | Low | Non-text values are dropped (required fields then report "required") |

**Test-harness defect fixed:** the pytest fixture kept one app context open, so Flask-Login's cached user
(`g._login_user`) leaked between requests and between test clients. A teardown hook now clears it, so tests
see a fresh `g` per request as in production. All earlier tests still pass under the stricter harness.

**Verified as not a defect:** a deactivated user is signed out on their next request (Flask-Login's
`is_authenticated` follows `is_active`); WTForms 3.3's `URL()` validator only accepts `http`/`https`, so
`javascript:` links cannot be stored; every `innerHTML` interpolation is escaped and every embedded JSON block
uses `|tojson`; all form `Length` limits and AI-derived strings fit their columns; corrupt, empty and
extension-less uploads get clear messages and leave no database rows; the PDF stress test produced no text
outside the page margins.

**Noted, not changed:** WTForms 3.3 emits a deprecation warning for tuple-style `SelectField` choices. It is
harmless with the pinned `WTForms==3.3.2` and only needs attention before upgrading to 3.4.

## 8. Third deep QA pass (13 November 2026)

**Method:** dependency check (`pip check`); the CLI run twice against a scratch database (`init-db`, `seed-db`,
`create-admin`, invalid input); `database/careerai.sql` regenerated and diffed against the models; SQL queries
counted on 20 pages with realistic data (30 interviews, 20 analysed resumes, 15 built resumes, 10 roadmaps,
150 students); a review of how times are shown; 27 pages × 2 widths reloaded in headless Chrome (54 loads)
after the changes; an accessibility check of the resume builder form.

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 22 | N+1 queries: the dashboard ran 73 SQL queries, the job list 39, the resume list 21, the builder list 17, the admin user page 24, growing with the amount of data | Medium (performance) | Batch/joined loading of skills, analyses and builder sections; one skill index per request. Now 19 / 3 / 2 / 3 / 4 queries, independent of history |
| 23 | Builder "Saved at" time was UTC with no label (5 hours off for a user in Pakistan) | Low | Shown in the browser's local time |
| 24 | All other timestamps were shown in UTC (labelled, but not the user's time) | Low (UX) | Rendered as `<time>` elements and converted to the viewer's time zone; the UTC value stays as a tooltip and as the no-JavaScript fallback |
| 25 | Labels in the builder's repeatable entries (education, experience, skills…) were not linked to their inputs, so screen readers did not announce them | Low (accessibility) | Unique ids per entry and `label for`; verified in Chrome: 32 of 32 inputs labelled, no duplicate ids |
| 26 | `create-admin` accepted passwords without letters or numbers (`12345678`), unlike the registration form | Low | Same rule as registration |

**Verified as not a defect:** `pip check` finds no broken requirements; `init-db`/`seed-db` are idempotent
(second run adds nothing) and `create-admin` updates an existing admin; the generated SQL matches the
committed `database/careerai.sql` exactly; the interview report retry, finish-early, roadmap progress and
cascade-delete flows are already covered by tests; after all changes the 54 browser loads show 0 JavaScript
errors, 0 horizontal overflow and every timestamp converted to local time.

The N+1 regression test was checked by mutation: with the eager loading removed it fails, with it restored it passes.

## 9. Fourth deep QA pass (13 November 2026)

**Method:** a review of the Gemini integration against the real `google-genai` response types (blocked prompts,
safety stops, token limits, retries, error messages, prompt construction); a review of HTTP security headers; a
Content-Security-Policy check in headless Chrome with the real response headers (27 pages × 2 widths, plus an
injected-script test); an automated accessibility scan of all 27 pages with axe-core 4.10 (WCAG A/AA rules).

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 27 | Resume text or answers containing `<<<RESUME_END>>>` could close the untrusted-data block and append text that reads as instructions (prompt injection) | Medium (security) | Delimiter sequences inside user text are neutralised before the prompt is built |
| 28 | No Content-Security-Policy, so any missed escaping would have let injected script run | Medium (defence in depth) | CSP with a per-request nonce on the 6 inline scripts; verified in Chrome that an injected `<script>` and an `onerror` handler are both blocked |
| 29 | When Gemini blocked a request (safety filter) or stopped at the token limit, the app re-sent the identical prompt and then showed "unexpected response format" | Low | Detected from `prompt_feedback` / `finish_reason`; a specific, non-retryable message; no second request |
| 30 | Text contrast below WCAG AA on most pages: grey text 4.0–4.4:1, white-on-yellow badges and yellow text 1.6:1, green status text 4.2:1, faded chip text 3.9–4.2:1 | Medium (accessibility) | Darker muted colour (≥ 4.8:1 everywhere), dark text on yellow badges (8.3:1), darker warning and success text |
| 31 | Interview chat and builder preview were scrollable but not reachable with the keyboard; the skill-level dropdown on the profile had no accessible name | Low (accessibility) | `tabindex="0"` with a role and label on both regions; `aria-label` on the dropdown |

**Result after fixes:** axe-core reports **0 serious or critical violations on all 27 pages**; 54 browser loads
under the real CSP show 0 JavaScript errors, 0 CSP violations and no horizontal overflow (two transient Google
Fonts download failures were re-run clean).

**Verified as not a defect:** API keys never reach the browser or the logs (the SDK sends the key in a request
header; errors are translated to fixed messages); the AI rate limiter is guarded by a lock; invalid-JSON retries
do not use up a second rate-limit slot; `python app.py` binds to 127.0.0.1 and debug mode is on only in the
development configuration.

**To check with a real API key (add to M-checklist):** Gemini 2.5 models count "thinking" tokens toward
`max_output_tokens` (8192). If long results such as roadmaps ever show "The AI's answer was too long and was
cut off", raise the limit in `ai_service.generate_json`.

## 10. Design QA pass — "Ink & Ivory" redesign (16 November 2026)

**Method:** a search for leftovers of the old design; an offline test in headless Chrome with every external host
blocked; a keyboard-focus check of every focusable element on 27 pages; stress pages (a 120-character name,
long job titles, all four alert types, form validation errors) at 1440 px and 500 px; and an axe-core scan at
**all** impact levels (not only serious/critical) at both widths, 35 pages in total.

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 32 | Without internet the interface fell apart: Bootstrap, icons, Chart.js and both fonts came from CDNs, so layouts collapsed into plain text, icons and charts vanished (a real risk for a classroom demo) | High (availability) | All front-end libraries and fonts bundled in `static/vendor/`, each verified against its official SRI hash or npm sha512 checksum; the CSP now allows only the app's own origin |
| 33 | Form validation text, such as the red "I agree…" label on registration, used Bootstrap's built-in red (`#dc3545`, 4.0:1), below WCAG AA | Medium (accessibility) | Bootstrap's validation colour variables remapped to the palette (≥ 6:1) |
| 34 | Heading levels skipped on 9 pages (e.g. `h1` → `h5`), and a hidden `h5` in the loading overlay sat on every page | Moderate (accessibility) | Headings re-levelled with Bootstrap size classes so they look identical; the overlay title became a status paragraph |
| 35 | Landing, login, register and error pages had no `<main>` landmark; profile and interview chat had no `<h1>` | Moderate (accessibility) | `<main>` added; visually hidden page headings for the two pages whose title lives in the top bar |
| 36 | The top-bar page label was an `<h2>` that repeated the page's real title | Low | Plain element |

**Result after fixes:** axe-core reports **0 violations of any severity on all 35 pages at both widths**; 70 page
loads with every internet host blocked show 0 errors and 0 overflow; every focusable control shows a visible
focus indicator. The stress pages wrap and truncate cleanly.

**Verified as not a defect:** the template-picker cards do show a 2 px emerald focus outline (a first-pass
false positive); remaining Bootstrap utilities (`rounded-3`, `shadow-sm`, `border`) inherit the palette; the
hex colours in the builder's template thumbnails are the resume templates' own colours; outbound "Apply" links
to sample job sites are ordinary links and do not affect offline use.

## 11. Sixth deep QA pass — live database and real CSRF (22 November 2026)

Earlier passes used SQLite with CSRF switched off, as the test fixtures do. This pass ran CareerAI against a
**live MariaDB 13.0.2 server** (a temporary instance on its own port and data folder, so no real data was
touched), with the development configuration and **CSRF protection switched on**.

| Check | Result |
|-------|--------|
| Import the committed `database/careerai.sql` into a real server | ✅ No errors; 17 InnoDB tables in `utf8mb4_unicode_ci`; 178 seed rows (48 skills, 12 jobs, 82 job skills, 31 resources, 5 templates) |
| SQL file matches the models | ✅ Regenerated with `scripts/generate_sql.py`: identical except seed timestamps |
| Full pytest suite against MariaDB instead of SQLite | ✅ **176 passed, 0 failed** |
| Form limits vs. column sizes (MySQL strict mode rejects longer values; SQLite does not) | ✅ Every text input is limited to its column size or to a fixed list of choices |
| End-to-end with CSRF on: `create-admin` → register → 9 student pages → add a skill → resume upload → interview → Resume Builder → admin | ✅ 0 problems |
| 4-byte emoji, accented letters and a 120-character name | ✅ Stored and shown exactly (utf8mb4) |
| Max-length job (150/150/120/80/5000/500 characters) saved by an admin | ✅ Saved; no "Data too long" error |
| POST without a CSRF token; Builder autosave without the `X-CSRFToken` header | ✅ Friendly 400 page; JSON request rejected, and accepted with the header |
| No Gemini key: resume upload and interview start | ✅ Clear message; the resume is kept for retry; no analysis or interview is invented |
| Resume Builder PDF with emoji in the name | ✅ PDF produced; the user is told which characters the PDF fonts cannot show |

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 37 | `docs/PRESENTATION_OUTLINE.md` showed outdated figures to the examiner: 87 and 129 tests (real: 176), 14 tables (real: 17); no mention of the Resume Builder, the redesign, offline support or the newer security features | Medium (presentation accuracy) | Figures corrected; design, offline and security bullet points added; hotspot backup added to the demo checklist |
| 38 | Two tests used SQLAlchemy's legacy `Query.get()` (deprecation warning) | Low | Replaced with `db.session.get()` |

**Remaining warnings (not defects):** two deprecation notices come from inside Flask-Login and WTForms. Both
libraries are pinned in `requirements.txt`, so the notices cannot turn into failures on a fresh install.

**Note for the demo machine:** the PC's own MariaDB service listens on all network interfaces (`0.0.0.0:3306`).
On shared exhibition Wi-Fi, keep a strong root password or bind it to `127.0.0.1`.

## 12. AI model update (29 November 2026)

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 39 | The default Gemini model `gemini-2.5-flash` is being retired: requests are redirected to `gemini-3.5-flash-lite` from 1 December 2026, and Google can block projects that have not used a retiring model before | High | Default changed to `gemini-3.8-flash` in `config.py`, `ai_service.py`, `.env.example` and the README. `GEMINI_MODEL` in `.env` still overrides it. All 176 tests pass. |

## 13. Real AI providers and OpenAI support (5 December 2026)

The manual checklist M1-M8 was automated with the development configuration (CSRF on), the local MariaDB server
and **real** AI calls, using a temporary QA account that is deleted afterwards with its files.

| Run | Result | Notes |
|-----|--------|-------|
| Gemini, slow mobile hotspot | 5/14 | AI steps failed on timeouts, DNS failures and dropped connections |
| Gemini, good connection | 11/14 | Failures: Gemini "high demand" (503), a timeout (504), and then the **free-tier limit of 20 requests per day per model** |
| OpenAI `gpt-5.4-mini` | 14/15 | Every AI step passed in 1-9 s. The one failure was the test itself: the roadmap step was saved (17%), but the test expected a JSON reply to a normal form post |

In every failure the app showed a clear message, saved no invented result and allowed a retry (an interview
whose report failed stays "awaiting report").

| # | Change | Why |
|---|--------|-----|
| 40 | **OpenAI support** (`AI_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TIMEOUT`) through the same `generate_json` function: same prompts, JSON mode, validation, one retry on malformed output, refusal and truncation handling, friendly error messages | Gemini's free tier (20 requests/day) is too small for a live demo |
| 41 | Pages that name the AI (landing page, resume upload notice) show the provider that is actually configured | The upload page tells users where their resume text is sent, so it must be accurate |

**Tests:** 22 new tests in `tests/test_openai_provider.py`. **Total: 198 passed.**

## 14. Premium motion layer (5 December 2026)

New files `app/static/css/motion.css` and `app/static/js/motion.js` (bundled, no external libraries):
page-to-page view transitions, a cascading entrance for page content, scroll reveal below the fold, count-up
numbers, animated score rings and progress bars, button sheen and lift, card spotlight, a glass top bar on scroll,
a drifting aurora on the landing page, and a redesigned loading screen. Charts draw in smoothly.

Checked in headless Chrome on the running app (desktop 1440 px and mobile 390 px): no JavaScript, console or
Content-Security-Policy errors; no content left hidden after animations; no horizontal overflow on mobile. With
**reduced motion** turned on, no animation runs and every element is visible immediately. **198 tests pass.**

## 15. Premium surface layer (6 December 2026)

New `app/static/css/premium.css`: warm ambient light and paper grain on every page, layered card shadows, a
deep-navy gradient sidebar with a soft glow, a dark "hero" welcome panel on the dashboard (with quick actions and
a glass profile-completion card), coloured icon tiles on the stats, a gold highlighter under the landing headline,
icon tiles and gradient numerals on the feature grid, and a floating resume-score card on the login screen.

Checked in headless Chrome (desktop and mobile): no errors, nothing left hidden, no horizontal overflow. New
text/background pairs measured at their lowest contrast: 4.64:1 to 17.1:1 (WCAG AA needs 4.5:1). **198 tests pass.**

## 16. Deep QA after the design and OpenAI changes (6 December 2026)

**Method:** a QA student was given real data through the app with real OpenAI calls (resume analysis, a
completed interview, career guidance, a roadmap, a built resume). Then 27 pages (public, student and admin) were
loaded in headless Chrome at 1440 px and 390 px (54 loads), each checked for JavaScript exceptions, console and
Content-Security-Policy errors, content left invisible, horizontal overflow, broken images, charts that drew
nothing, and an axe-core 4.10.2 scan at all impact levels. A reduced-motion pass and a landing-page anchor test
followed. The QA account and its files were deleted afterwards.

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 42 | **Charts crashed while animating** ("this._fn is not a function") on the dashboard: the motion pass replaced `Chart.defaults.animation`, wiping Chart.js internals. Earlier checks missed it because their dashboard had no data | High | Set only `duration` and `easing` on the existing object |
| 43 | On phones, tables that scroll sideways (job detail, admin user detail) could not be reached or scrolled with the keyboard (axe "serious": scrollable-region-focusable) | Medium (accessibility) | Scrolling tables get `tabindex="0"`, `role="region"`, a label from their card title, and a focus outline |

**After the fixes:** 0 issues on all 54 page loads (the only log entry is the intended 404 of the error page);
all 7 charts draw; nothing animates and nothing is hidden with reduced motion.

**AI scoring calibration** (OpenAI `gpt-5.4-mini`, one question, each answer scored twice): strong answer 94 / 95,
short correct answer 53 / 52, wrong answer 22 / 27. Scores are consistent between runs and follow answer quality.

**Tests:** 198 passed.
