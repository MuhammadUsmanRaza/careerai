"""Render every page with realistic data to catch template / routing errors."""
import io
import re

from app.models import Interview, Job, LearningRoadmap, Resume, Skill, UserSkill
from tests.conftest import make_docx_bytes


def test_public_pages(client):
    for url in ["/", "/auth/login", "/auth/register"]:
        res = client.get(url)
        assert res.status_code == 200, url
        assert b'name="csrf-token"' in res.data


def test_unknown_page_returns_404_template(client):
    res = client.get("/does-not-exist")
    assert res.status_code == 404 and b"Page not found" in res.data


def test_every_student_page_with_data(student_client, student, db, fake_ai):
    for name in ("Python", "Flask", "SQL"):
        db.session.add(UserSkill(user_id=student.id, skill_id=Skill.query.filter_by(name=name).one().id))
    db.session.commit()

    student_client.post("/resume/", data={"resume": (io.BytesIO(make_docx_bytes()), "cv.docx")},
                        content_type="multipart/form-data")
    student_client.post("/interview/", data={"job_role": "Python Developer", "difficulty": "Hard",
                                             "total_questions": "3"})
    interview = Interview.query.one()
    for _ in range(2):
        db.session.refresh(interview)
        q = interview.current_question
        student_client.post(f"/interview/{interview.id}/answer", json={"question_id": q.id, "answer": "Answer"})
    chat = student_client.get(f"/interview/{interview.id}/chat")
    assert chat.status_code == 200 and b"AI feedback" in chat.data and b"Q3 follow-up?" in chat.data
    db.session.refresh(interview)
    q = interview.current_question
    student_client.post(f"/interview/{interview.id}/answer", json={"question_id": q.id, "answer": "Final"})

    student_client.post("/career/", data={"education_level": "Bachelor's", "field_of_study": "CS",
                                          "interests": "backend"})
    student_client.post("/career/roadmaps", data={"target_role": "Backend", "missing_skills": "Docker",
                                                  "hours_per_week": "10"})
    resume = Resume.query.one()
    roadmap = LearningRoadmap.query.one()
    job = Job.query.first()

    urls = ["/dashboard", "/profile", "/resume/", f"/resume/{resume.id}", "/interview/",
            f"/interview/{interview.id}/results", "/career/", "/career/roadmaps",
            "/career/roadmaps?role=Data+Analyst&skills=SQL", f"/career/roadmaps/{roadmap.id}", "/jobs/",
            f"/jobs/{job.id}", "/jobs/skill-gap", f"/jobs/skill-gap?job_id={job.id}", "/interview/?role=Tester"]
    for url in urls:
        res = student_client.get(url)
        assert res.status_code == 200, url
        html = res.data.decode()
        # every internal link on the page must resolve (no dead links)
        for href in set(re.findall(r'href="(/[^"#]*)', html)):
            if href.startswith("/static/"):
                continue
            target = student_client.get(href)
            assert target.status_code in (200, 302), f"{url} -> {href} returned {target.status_code}"

    dash = student_client.get("/dashboard").data.decode()
    assert "Completed Hard interview for Python Developer — 74/100" in dash
    assert "Resume analysed — score 72/100" in dash
    assert "Python Developer" in dash   # career recommendation shown


def test_every_admin_page_links(admin_client, student):
    for url in ["/admin/", "/admin/users", f"/admin/users/{student.id}", "/admin/activity", "/admin/jobs",
                "/admin/skills", "/admin/jobs/new", f"/admin/jobs/{Job.query.first().id}/edit"]:
        res = admin_client.get(url)
        assert res.status_code == 200, url
        for href in set(re.findall(r'href="(/[^"#]*)', res.data.decode())):
            if href.startswith("/static/"):
                continue
            assert admin_client.get(href).status_code in (200, 302), f"{url} -> {href}"
