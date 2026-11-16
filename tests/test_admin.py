"""Admin module tests."""
from app.models import Job, JobSkill, Skill, User, UserSkill
from tests.conftest import make_user


def test_admin_dashboard_statistics(admin_client, student):
    res = admin_client.get("/admin/")
    assert res.status_code == 200
    assert b"Registered students" in res.data and b"Active job listings" in res.data


def test_admin_pages_render(admin_client, student):
    for url in ["/admin/users", f"/admin/users/{student.id}", "/admin/activity",
                "/admin/activity?tab=interviews", "/admin/jobs", "/admin/jobs/new", "/admin/skills"]:
        assert admin_client.get(url).status_code == 200, url


def test_user_search(admin_client, student, other_student):
    html = admin_client.get("/admin/users?q=other").data.decode()
    assert "Other Person" in html and "Test Student" not in html


def test_toggle_and_delete_student(admin_client, student, db):
    admin_client.post(f"/admin/users/{student.id}/toggle")
    db.session.refresh(student)
    assert student.is_active_account is False
    admin_client.post(f"/admin/users/{student.id}/delete")
    assert db.session.get(User, student.id) is None


def test_admin_cannot_delete_admin(admin_client, db):
    admin = User.query.filter_by(email="admin@test.com").one()
    admin_client.post(f"/admin/users/{admin.id}/delete")
    assert db.session.get(User, admin.id) is not None


def test_create_edit_delete_job(admin_client, db):
    res = admin_client.post("/admin/jobs/new", data={
        "title": "Graduate Engineer", "company": "Real Co", "location": "Lahore", "job_type": "Full-time",
        "experience_level": "Entry", "description": "Great role", "apply_url": "https://example.com/apply",
        "required_skills": "Python, python, Rust", "preferred_skills": "Docker", "is_active": "y"})
    assert res.status_code == 302
    job = Job.query.filter_by(title="Graduate Engineer").one()
    assert job.is_sample is False and job.is_active is True
    skills = {(js.skill.name, js.importance) for js in job.skills}
    assert skills == {("Python", "required"), ("Rust", "required"), ("Docker", "preferred")}  # dedup + new skill

    admin_client.post(f"/admin/jobs/{job.id}/edit", data={
        "title": "Graduate Engineer II", "company": "Real Co", "location": "Lahore", "job_type": "Remote",
        "experience_level": "Junior", "description": "Updated", "required_skills": "Docker",
        "preferred_skills": "", "is_active": "y"})
    db.session.refresh(job)
    assert job.title == "Graduate Engineer II" and job.job_type == "Remote"
    assert [(js.skill.name, js.importance) for js in job.skills] == [("Docker", "required")]

    admin_client.post(f"/admin/jobs/{job.id}/toggle")
    db.session.refresh(job)
    assert job.is_active is False
    admin_client.post(f"/admin/jobs/{job.id}/delete")
    assert db.session.get(Job, job.id) is None
    assert JobSkill.query.filter_by(job_id=job.id).count() == 0


def test_skills_and_categories(admin_client, db):
    admin_client.post("/admin/skills", data={"new-name": "Kotlin", "new-category": "Mobile", "new-submit": "y"})
    assert Skill.query.filter_by(name="Kotlin", category="Mobile").count() == 1
    admin_client.post("/admin/skills", data={"new-name": "kotlin", "new-category": "X", "new-submit": "y"})
    assert Skill.query.filter(Skill.name.ilike("kotlin")).count() == 1      # duplicate prevented

    admin_client.post("/admin/skills", data={"cat-old_category": "Mobile", "cat-new_category": "Mobile Dev",
                                             "cat-submit": "y"})
    assert Skill.query.filter_by(name="Kotlin").one().category == "Mobile Dev"

    skill = Skill.query.filter_by(name="Kotlin").one()
    admin_client.post(f"/admin/skills/{skill.id}/category", data={"category": "Programming Languages"})
    assert db.session.get(Skill, skill.id).category == "Programming Languages"


def test_delete_skill_cascades(admin_client, db):
    student = make_user(email="s2@test.com")
    python = Skill.query.filter_by(name="Python").one()
    db.session.add(UserSkill(user_id=student.id, skill_id=python.id))
    db.session.commit()
    assert JobSkill.query.filter_by(skill_id=python.id).count() > 0
    admin_client.post(f"/admin/skills/{python.id}/delete")
    assert db.session.get(Skill, python.id) is None
    assert JobSkill.query.filter_by(skill_id=python.id).count() == 0
    assert UserSkill.query.filter_by(skill_id=python.id).count() == 0
