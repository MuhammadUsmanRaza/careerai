"""Systematic QA sweeps over EVERY route (generated from the URL map, so new routes are covered automatically).

1. Anonymous users are redirected to login on every non-public route.
2. Every POST route rejects requests without a CSRF token.
3. Role separation: students cannot reach admin routes; admins cannot reach student tools.
4. IDOR: a second student gets 404 on every route that takes another student's record id.
5. Rendered HTML: no duplicate element ids, every POST form carries a CSRF token, no unrendered Jinja.
"""
import io
import re
from collections import Counter

import pytest

from app.models import (GeneratedResume, Interview, LearningRoadmap, Resume, ResumeTemplate, Skill, UserSkill)
from tests.conftest import login, make_docx_bytes, make_user

PUBLIC = {"dashboard.landing", "auth.login", "auth.register", "static"}


def _rules(app):
    for rule in app.url_map.iter_rules():
        if rule.endpoint in PUBLIC:
            continue
        for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
            yield rule, method


def _url(rule, value=1):
    return re.sub(r"<int:[a-z_]+>", str(value), rule.rule)


def test_every_private_route_requires_login(app, client):
    checked = 0
    for rule, method in _rules(app):
        res = client.open(_url(rule), method=method)
        assert res.status_code == 302 and "/auth/login" in res.headers["Location"], (method, rule.rule)
        checked += 1
    assert checked >= 50


def test_every_post_route_enforces_csrf(app, student, db):
    app.config["WTF_CSRF_ENABLED"] = True
    c = app.test_client()
    # log in via the session directly (the login form itself needs a token)
    with c.session_transaction() as sess:
        sess["_user_id"] = student.get_id()
        sess["_fresh"] = True
    posts = [(r, m) for r, m in _rules(app) if m == "POST"] + [(None, "POST")]
    for rule, _method in posts:
        url = _url(rule) if rule else "/auth/login"
        for kwargs in ({"data": {}}, {"json": {}}):
            res = c.post(url, **kwargs)
            assert res.status_code == 400, (url, kwargs, res.status_code)


def test_students_blocked_from_admin_routes(app, student_client):
    for rule, method in _rules(app):
        if rule.endpoint.startswith("admin."):
            assert student_client.open(_url(rule), method=method).status_code == 403, rule.rule


def test_admins_blocked_from_student_tools(app, admin_client):
    for rule, method in _rules(app):
        bp = rule.endpoint.split(".")[0]
        if bp in ("resume", "interview", "career", "jobs", "builder") or rule.endpoint in (
                "dashboard.profile", "dashboard.add_skill", "dashboard.delete_skill"):
            assert admin_client.open(_url(rule), method=method).status_code == 403, rule.rule


@pytest.fixture()
def owned_records(client, student, db, fake_ai):
    """Create one of every user-owned record for `student` through the real UI."""
    login(client, student.email)
    client.post("/resume/", data={"resume": (io.BytesIO(make_docx_bytes()), "cv.docx")},
                content_type="multipart/form-data")
    client.post("/interview/", data={"job_role": "Dev", "difficulty": "Easy", "total_questions": "3"})
    client.post("/career/roadmaps", data={"target_role": "Dev", "missing_skills": "Docker", "hours_per_week": "5"})
    client.post("/builder/new", data={"template": "modern", "title": "CV"})
    skill = Skill.query.filter_by(name="Python").one()
    db.session.add(UserSkill(user_id=student.id, skill_id=skill.id))
    db.session.commit()
    client.post("/auth/logout")
    roadmap = LearningRoadmap.query.one()
    return {
        "resume_id": Resume.query.one().id,
        "interview_id": Interview.query.one().id,
        "roadmap_id": roadmap.id,
        "item_id": roadmap.items[0].id,
        "user_skill_id": UserSkill.query.filter_by(user_id=student.id).one().id,
        "builder_id": GeneratedResume.query.one().id,
    }


def test_no_idor_on_any_owned_record(app, client, owned_records, other_student):
    login(client, other_student.email)
    param_map = {"resume_id": None, "interview_id": "interview_id", "roadmap_id": "roadmap_id",
                 "item_id": "item_id", "user_skill_id": "user_skill_id"}
    checked = 0
    for rule, method in _rules(app):
        params = re.findall(r"<int:([a-z_]+)>", rule.rule)
        if not params or rule.endpoint.startswith("admin.") or rule.endpoint.startswith("jobs."):
            continue
        name = params[0]
        key = "builder_id" if rule.endpoint.startswith("builder.") else param_map.get(name) or name
        url = rule.rule.replace(f"<int:{name}>", str(owned_records[key]))
        res = client.open(url, method=method, json={} if method == "POST" else None)
        assert res.status_code == 404, (method, url, res.status_code)
        checked += 1
    assert checked >= 24


def test_rendered_html_is_well_formed(app, student_client, student, db, fake_ai):
    """Duplicate ids, POST forms without CSRF tokens and leaked template syntax on every GET page."""
    # Give the student data so every page renders its full content
    student_client.post("/resume/", data={"resume": (io.BytesIO(make_docx_bytes()), "cv.docx")},
                        content_type="multipart/form-data")
    student_client.post("/interview/", data={"job_role": "Dev", "difficulty": "Easy", "total_questions": "3"})
    student_client.post("/career/", data={"education_level": "Bachelor's", "field_of_study": "CS",
                                          "interests": "web"})
    student_client.post("/career/roadmaps", data={"target_role": "Dev", "missing_skills": "", "hours_per_week": "5"})
    student_client.post("/builder/new", data={"template": "modern", "title": "CV"})
    ids = {"resume_id": Resume.query.one().id, "interview_id": Interview.query.one().id,
           "roadmap_id": LearningRoadmap.query.one().id, "job_id": 1, "builder": GeneratedResume.query.one().id}
    pages = ["/dashboard", "/profile", "/resume/", f"/resume/{ids['resume_id']}", "/interview/",
             f"/interview/{ids['interview_id']}/chat", "/career/", "/career/roadmaps",
             f"/career/roadmaps/{ids['roadmap_id']}", "/jobs/", "/jobs/1", "/jobs/skill-gap?job_id=1",
             "/builder/", "/builder/new", f"/builder/{ids['builder']}/edit"]
    student_client.post("/auth/logout")
    from app.cli import create_admin_account
    create_admin_account("qa-admin@test.com", "Password123", "QA Admin")
    admin_pages = ["/admin/", "/admin/users", f"/admin/users/{student.id}", "/admin/activity", "/admin/jobs",
                   "/admin/jobs/new", "/admin/jobs/1/edit", "/admin/skills"]

    def check(client, url):
        app.config["WTF_CSRF_ENABLED"] = True     # render pages exactly as in production
        try:
            html = client.get(url).data.decode()
        finally:
            app.config["WTF_CSRF_ENABLED"] = False
        # ids inside <template> elements are cloned per entry at runtime; check the live document only
        live = re.sub(r"<template.*?</template>", "", html, flags=re.S)
        dupes = [i for i, n in Counter(re.findall(r'\sid="([^"]+)"', live)).items() if n > 1]
        assert not dupes, (url, dupes)
        for form in re.findall(r"<form[^>]*method=\"post\"[^>]*>.*?</form>", html, flags=re.S | re.I):
            assert re.search(r'name="([a-z]+-)?csrf_token"', form), (url, form[:120])
        assert "{{" not in live and "{%" not in live, url

    for url in [u for u in pages]:
        login(student_client, student.email)
        check(student_client, url)
    student_client.post("/auth/logout")
    login(student_client, "qa-admin@test.com")
    for url in admin_pages:
        check(student_client, url)
    for url in ["/", "/auth/login", "/auth/register"]:
        check(app.test_client(), url)
