"""AI Resume Builder tests: templates, validation, persistence, PDF, management, AI, analyzer integration."""
import copy
import json
import os
from types import SimpleNamespace

import pdfplumber
import pytest

from app.models import (GeneratedResume, Resume, ResumeAnalysis, ResumeSection, ResumeTemplate, Skill,
                        UserSkill)
from app.services import ai_service, pdf_service
from app.services import resume_builder_service as rbs
from tests.conftest import login

PAYLOAD = {
    "title": "Python Developer CV",
    "target_role": "Junior Python Developer",
    "template": "modern",
    "personal": {"full_name": "Ayesha Khan", "email": "ayesha@example.com", "phone": "+92 300 1234567",
                 "address": "Lahore, Pakistan", "linkedin_url": "https://linkedin.com/in/ayesha",
                 "portfolio_url": "https://github.com/ayesha",
                 "summary": "Computer science student who builds web applications with Python and Flask."},
    "education": [{"degree": "BS Computer Science", "institution": "University of the Punjab", "field": "",
                   "start": "2022-09", "end": "", "current": True, "grade": "3.6/4.0"}],
    "experience": [{"job_title": "Teaching Assistant", "company": "University of the Punjab", "location": "Lahore",
                    "start": "2024-02", "end": "2024-12", "current": False,
                    "responsibilities": "Helped 60 students debug Python labs\n- Graded weekly assignments",
                    "achievements": "Created a lab guide used by the whole course"}],
    "skills": [{"name": "Python", "category": "technical", "level": "Advanced"},
               {"name": "Teamwork", "category": "soft", "level": ""},
               {"name": "Urdu", "category": "language", "level": "Native"}],
    "projects": [{"title": "Student Portal", "description": "Flask web app for course registration.",
                  "technologies": "Python, Flask, MySQL", "url": "https://github.com/ayesha/portal"}],
    "certifications": [{"name": "Python Essentials", "issuer": "Cisco Networking Academy",
                        "issue_date": "2023-05", "url": ""}],
}


def payload(**changes):
    data = copy.deepcopy(PAYLOAD)
    data.update(changes)
    return data


def create(client, template="modern", prefill=False):
    res = client.post("/builder/new", data={"template": template, "title": "My CV",
                                            "prefill": "y" if prefill else ""})
    assert res.status_code == 302
    return GeneratedResume.query.order_by(GeneratedResume.id.desc()).first()


def pdf_text(path):
    with pdfplumber.open(path) as pdf:
        return len(pdf.pages), "\n".join(page.extract_text() or "" for page in pdf.pages)


# ---------------------------------------------------------------- templates & creation
def test_five_templates_seeded(app):
    slugs = [t.slug for t in ResumeTemplate.query.order_by(ResumeTemplate.sort_order)]
    assert slugs == ["modern", "professional", "minimal", "creative", "ats"]
    assert ResumeTemplate.query.filter_by(slug="ats").one().is_ats_friendly


def test_template_selection_and_create(student_client, student):
    page = student_client.get("/builder/new")
    assert page.status_code == 200 and b"ATS-friendly" in page.data
    resume = create(student_client, "creative")
    assert resume.user_id == student.id and resume.template.slug == "creative" and resume.title == "My CV"
    assert student_client.get(f"/builder/{resume.id}/edit").status_code == 200


def test_create_rejects_unknown_template(student_client):
    student_client.post("/builder/new", data={"template": "fancy"})
    assert GeneratedResume.query.count() == 0


def test_prefill_uses_only_profile_data(student_client, student, db):
    student.phone, student.location, student.institution = "123", "Karachi", "NED University"
    student.field_of_study, student.education_level, student.graduation_year = "Software Eng", "Bachelor's", 2026
    db.session.add(UserSkill(user_id=student.id, skill_id=Skill.query.filter_by(name="SQL").one().id,
                             proficiency="advanced"))
    db.session.commit()
    resume = create(student_client, prefill=True)
    data = rbs.resume_to_dict(resume)
    assert data["personal"]["phone"] == "123" and data["personal"]["address"] == "Karachi"
    assert data["education"] == [{"degree": "Bachelor's", "institution": "NED University", "field": "Software Eng",
                                  "start": "", "end": "2026-06", "current": False, "grade": ""}]
    assert data["skills"] == [{"name": "SQL", "category": "technical", "level": "Advanced"}]
    assert data["experience"] == [] and data["certifications"] == []   # nothing invented


# ---------------------------------------------------------------- saving & validation
def test_save_persists_all_sections(student_client, db):
    resume = create(student_client)
    res = student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    assert res.status_code == 200 and res.get_json()["ok"]
    db.session.refresh(resume)
    data = rbs.resume_to_dict(resume)
    assert data["personal"]["full_name"] == "Ayesha Khan" and resume.template.slug == "modern"
    assert [s["name"] for s in data["skills"]] == ["Python", "Teamwork", "Urdu"]   # order kept
    assert data["experience"][0]["responsibilities"].startswith("Helped 60 students")
    assert data["education"][0]["current"] is True and data["education"][0]["end"] == ""
    assert ResumeSection.query.filter_by(generated_resume_id=resume.id).count() == 7


def test_save_replaces_sections_and_drops_empty_entries(student_client, db):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    data = payload(skills=[{"name": "Go", "category": "technical", "level": ""},
                           {"name": "", "category": "technical", "level": ""}], projects=[])
    assert student_client.post(f"/builder/{resume.id}/save", json=data).status_code == 200
    db.session.refresh(resume)
    assert [s.data["name"] for s in resume.entries("skill")] == ["Go"]
    assert resume.entries("project") == []


@pytest.mark.parametrize("change, message", [
    ({"personal": {**PAYLOAD["personal"], "full_name": ""}}, "Full name is required"),
    ({"personal": {**PAYLOAD["personal"], "email": "not-an-email"}}, "Email address is not valid"),
    ({"personal": {**PAYLOAD["personal"], "linkedin_url": "javascript:alert(1)"}}, "must start with http"),
    ({"template": "fancy"}, "valid template"),
    ({"title": "x" * 200}, "at most 120"),
    ({"projects": [{"title": "", "description": "desc", "technologies": "", "url": ""}]}, "title is required"),
    ({"experience": [{**PAYLOAD["experience"][0], "start": "2024-05", "end": "2023-01"}]}, "end date is before"),
    ({"education": [{**PAYLOAD["education"][0], "start": "May 2022"}]}, "must be a month"),
    ({"skills": [{"name": "Python", "category": "magic", "level": ""}]}, "invalid category"),
    ({"certifications": [{"name": f"C{i}", "issuer": "", "issue_date": "", "url": ""} for i in range(30)]},
     "At most 25"),
])
def test_save_validation_rejects_bad_input(student_client, db, change, message):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    res = student_client.post(f"/builder/{resume.id}/save", json=payload(**change))
    body = res.get_json()
    assert res.status_code == 400 and not body["ok"]
    assert any(message in e for e in body["errors"]), body["errors"]
    db.session.refresh(resume)
    assert resume.full_name == "Ayesha Khan" and len(resume.entries("skill")) == 3   # nothing changed


def test_save_rejects_non_json(student_client):
    resume = create(student_client)
    assert student_client.post(f"/builder/{resume.id}/save", data="garbage").status_code == 400


# ---------------------------------------------------------------- PDF
@pytest.mark.parametrize("slug", ["modern", "professional", "minimal", "creative", "ats"])
def test_pdf_for_every_template(app, student, db, slug, tmp_path):
    template = ResumeTemplate.query.filter_by(slug=slug).one()
    path = str(tmp_path / f"{slug}.pdf")
    data = payload(template=slug)
    unsupported = pdf_service.render_pdf(data, template, path)
    pages, text = pdf_text(path)
    assert unsupported == set() and pages == 1
    for expected in ["Ayesha Khan", "Teaching Assistant", "Student Portal", "BS Computer Science",
                     "Python Essentials", "Sep 2022", "Present", "Helped 60 students debug Python labs"]:
        assert expected in text, (slug, expected)
    with open(path, "rb") as f:
        assert f.read(4) == b"%PDF"


def test_pdf_multi_page_keeps_all_text(app, tmp_path):
    template = ResumeTemplate.query.filter_by(slug="modern").one()
    jobs = [{"job_title": f"Engineer Role {i}", "company": f"Company {i}", "location": "", "start": "2020-01",
             "end": "2021-01", "current": False,
             "responsibilities": "\n".join(f"Responsibility {i}.{j} " + "with detailed explanation " * 4
                                           for j in range(5)), "achievements": f"Unique achievement {i}"}
            for i in range(25)]
    long_word = "Supercalifragilistic" * 12   # 240 chars without spaces
    data = payload(experience=jobs, projects=[{"title": "Long", "description": long_word, "technologies": "",
                                               "url": "https://example.com/" + "a" * 200}])
    path = str(tmp_path / "long.pdf")
    pdf_service.render_pdf(data, template, path)
    pages, text = pdf_text(path)
    assert pages >= 4
    flat = text.replace("\n", "")
    for i in range(25):       # nothing disappears across page breaks
        assert f"Engineer Role {i}" in text and f"Unique achievement {i}" in text
    assert long_word in flat  # long word wrapped, not cut off
    assert "Page 2" in text


def test_pdf_escapes_markup_and_reports_unsupported_chars(app, tmp_path):
    template = ResumeTemplate.query.filter_by(slug="ats").one()
    data = payload()
    data["personal"]["summary"] = "I like <b>bold</b> & <script>x</script> 🚀 — done"
    path = str(tmp_path / "x.pdf")
    unsupported = pdf_service.render_pdf(data, template, path)
    _pages, text = pdf_text(path)
    assert "<b>bold</b>" in text and "<script>x</script>" in text   # shown literally, not interpreted
    assert unsupported == {"🚀"}


def test_generate_download_and_regenerate(student_client, app, db):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    assert student_client.get(f"/builder/{resume.id}/download").status_code == 302   # nothing generated yet
    res = student_client.post(f"/builder/{resume.id}/pdf", data={"download": "1"})
    assert res.headers["Location"].endswith(f"/builder/{resume.id}/download")
    db.session.refresh(resume)
    first = resume.pdf_filename
    path = os.path.join(app.config["GENERATED_FOLDER"], first)
    assert os.path.exists(path) and not resume.pdf_is_stale
    dl = student_client.get(f"/builder/{resume.id}/download")
    assert dl.status_code == 200 and dl.data[:4] == b"%PDF"
    assert "Ayesha_Khan_Resume.pdf" in dl.headers["Content-Disposition"]
    dl.close()

    student_client.post(f"/builder/{resume.id}/save", json=payload(title="Edited"))
    db.session.refresh(resume)
    assert resume.pdf_is_stale
    student_client.post(f"/builder/{resume.id}/pdf")
    db.session.refresh(resume)
    assert resume.pdf_filename != first and not os.path.exists(path)   # old file removed


# ---------------------------------------------------------------- management & privacy
def test_list_duplicate_delete(student_client, app, db):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    student_client.post(f"/builder/{resume.id}/pdf")
    student_client.post(f"/builder/{resume.id}/duplicate")
    copy_ = GeneratedResume.query.filter(GeneratedResume.id != resume.id).one()
    assert copy_.title == "Copy of Python Developer CV" and copy_.pdf_filename is None
    assert rbs.resume_to_dict(copy_)["experience"] == rbs.resume_to_dict(resume)["experience"]
    page = student_client.get("/builder/").data.decode()
    assert "Python Developer CV" in page and "Copy of Python Developer CV" in page

    db.session.refresh(resume)
    pdf_path = os.path.join(app.config["GENERATED_FOLDER"], resume.pdf_filename)
    student_client.post(f"/builder/{resume.id}/delete")
    assert db.session.get(GeneratedResume, resume.id) is None and not os.path.exists(pdf_path)
    assert ResumeSection.query.filter_by(generated_resume_id=resume.id).count() == 0
    assert db.session.get(GeneratedResume, copy_.id) is not None


def test_other_users_cannot_access_built_resume(client, student, other_student, fake_ai):
    login(client, student.email)
    resume = create(client)
    client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    client.post(f"/builder/{resume.id}/pdf")
    client.post("/auth/logout")
    login(client, other_student.email)
    for url in [f"/builder/{resume.id}/edit", f"/builder/{resume.id}/download"]:
        assert client.get(url).status_code == 404, url
    for url in ["save", "pdf", "duplicate", "delete", "analyze", "ai/improve", "ai/skills"]:
        assert client.post(f"/builder/{resume.id}/{url}", json={}).status_code == 404, url
    assert "Python Developer CV" not in client.get("/builder/").data.decode()
    assert GeneratedResume.query.count() == 1


def test_admin_cannot_use_builder(admin_client):
    assert admin_client.get("/builder/").status_code == 403


def test_deleting_user_removes_built_resumes(admin_client, app, db):
    from tests.conftest import make_user
    user = make_user(email="builder@test.com")
    resume = GeneratedResume(user_id=user.id, template=ResumeTemplate.query.first(), title="T", full_name="U")
    db.session.add(resume)
    db.session.commit()
    stored, _ = pdf_service.generate_for(resume, rbs.resume_to_dict(resume))
    resume.pdf_filename = stored
    db.session.commit()
    admin_client.post(f"/admin/users/{user.id}/delete")
    assert GeneratedResume.query.count() == 0
    assert not os.path.exists(os.path.join(app.config["GENERATED_FOLDER"], stored))


# ---------------------------------------------------------------- AI assistant
def test_ai_improve_returns_suggestion(student_client, fake_ai):
    resume = create(student_client)
    res = student_client.post(f"/builder/{resume.id}/ai/improve", json={
        "field": "summary", "mode": "improve", "text": "i am student who like python",
        "context": {"target role": "Developer"}})
    body = res.get_json()
    assert res.status_code == 200 and body["suggestion"].endswith("(improved)")
    assert body["notes"] and body["new_numbers"] == []


@pytest.mark.parametrize("body, status", [
    ({"field": "hobbies", "mode": "improve", "text": "x" * 20}, 400),
    ({"field": "summary", "mode": "rewrite-everything", "text": "x" * 20}, 400),
    ({"field": "summary", "mode": "improve", "text": "short"}, 400),
    ({"field": "summary", "mode": "improve", "text": "x" * 3001}, 400),
])
def test_ai_improve_validation(student_client, fake_ai, body, status):
    resume = create(student_client)
    assert student_client.post(f"/builder/{resume.id}/ai/improve", json=body).status_code == status
    assert fake_ai.get("improve", 0) == 0


def test_ai_improve_failure_is_reported(student_client, monkeypatch, fake_ai):
    resume = create(student_client)

    def boom(*a, **k):
        raise ai_service.AIServiceError("The AI service is busy.")
    monkeypatch.setattr(ai_service, "improve_resume_text", boom)
    res = student_client.post(f"/builder/{resume.id}/ai/improve",
                              json={"field": "summary", "mode": "grammar", "text": "This is my summary text."})
    assert res.status_code == 503 and res.get_json()["error"] == "The AI service is busy."


def test_ai_skill_suggestions_exclude_existing(student_client, fake_ai):
    resume = create(student_client)
    assert student_client.post(f"/builder/{resume.id}/ai/skills").status_code == 400   # nothing written yet
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    body = student_client.post(f"/builder/{resume.id}/ai/skills").get_json()
    assert [s["name"] for s in body["skills"]] == ["REST APIs"]   # "Python" already listed → filtered


def test_find_new_numbers_flags_possible_fabrication():
    assert ai_service.find_new_numbers("Helped students debug labs", "Helped 60 students, improving grades 25%") \
        == ["25", "60"]
    assert ai_service.find_new_numbers("Helped 60 students", "Supported 60 students") == []


def test_improve_resume_text_prompt_and_validation(app, monkeypatch):
    prompts = []

    def generate_content(model, contents, config):
        prompts.append(contents)
        return SimpleNamespace(text=json.dumps({"suggestion": "Mentored 60 students in Python labs, cutting "
                                                              "debugging time by 30%.", "notes": ["Verify"]}))
    monkeypatch.setattr(ai_service, "_get_client",
                        lambda: SimpleNamespace(models=SimpleNamespace(generate_content=generate_content)))
    result = ai_service.improve_resume_text("responsibilities", "improve", "Helped 60 students debug Python labs",
                                            {"job title": "Teaching Assistant"})
    assert result["new_numbers"] == ["30"]          # 30% was not in the user's text → flagged
    assert "Never invent" in prompts[0] and "<<<TEXT_START>>>" in prompts[0]


# ---------------------------------------------------------------- analyzer integration
def test_analyze_built_resume_and_feedback_loop(student_client, student, fake_ai, db):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    res = student_client.post(f"/builder/{resume.id}/analyze")
    db.session.refresh(resume)
    analyzed = resume.analysis_resume
    assert res.headers["Location"].endswith(f"/resume/{analyzed.id}")
    assert analyzed.user_id == student.id and analyzed.file_type == "pdf"
    assert "Ayesha Khan" in analyzed.extracted_text and "Student Portal" in analyzed.extracted_text  # real PDF text
    assert analyzed.target_role == "Junior Python Developer"
    assert ResumeAnalysis.query.filter_by(resume_id=analyzed.id).count() == 1

    result_page = student_client.get(f"/resume/{analyzed.id}").data.decode()
    assert "Edit in Resume Builder" in result_page and f"/builder/{resume.id}/edit" in result_page
    editor = student_client.get(f"/builder/{resume.id}/edit").data.decode()
    assert "AI feedback from your last analysis" in editor and "Quantify project impact" in editor

    # Update based on feedback, analyse again → same analyzer record, new analysis history entry
    student_client.post(f"/builder/{resume.id}/save", json=payload(title="Improved CV"))
    student_client.post(f"/builder/{resume.id}/analyze")
    assert Resume.query.filter_by(user_id=student.id).count() == 1
    assert ResumeAnalysis.query.filter_by(resume_id=analyzed.id).count() == 2


def test_analyze_ai_failure_keeps_resume(student_client, monkeypatch, fake_ai):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)

    def boom(*a, **k):
        raise ai_service.AIServiceError("The AI service is unavailable right now.")
    monkeypatch.setattr(ai_service, "analyze_resume", boom)
    student_client.post(f"/builder/{resume.id}/analyze")
    assert Resume.query.count() == 1 and ResumeAnalysis.query.count() == 0


def test_builder_pages_and_links(student_client, fake_ai):
    resume = create(student_client)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    student_client.post(f"/builder/{resume.id}/analyze")
    import re
    for url in ["/builder/", "/builder/new", f"/builder/{resume.id}/edit", "/dashboard"]:
        res = student_client.get(url)
        assert res.status_code == 200, url
        for href in set(re.findall(r'href="(/[^"#]*)', res.data.decode())):
            if not href.startswith("/static/"):
                assert student_client.get(href).status_code in (200, 302), f"{url} -> {href}"


def test_editor_state_round_trips(student_client, db):
    """The editor posts back exactly the structure the server gave it (including the extra 'id' key)."""
    resume = create(student_client, prefill=True)
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    db.session.refresh(resume)
    state = rbs.resume_to_dict(resume)
    assert "id" in state
    assert student_client.post(f"/builder/{resume.id}/save", json=state).status_code == 200
    db.session.refresh(resume)
    after = rbs.resume_to_dict(resume)
    assert after == state
