"""Authentication, authorization and session tests."""
from app.models import User
from tests.conftest import PASSWORD, login, make_user


def register(client, email="new@test.com", password="Secret123", confirm=None, name="New User"):
    return client.post("/auth/register", data={
        "full_name": name, "email": email, "password": password,
        "confirm_password": confirm or password, "accept_terms": "y"})


def test_landing_page_public(client):
    res = client.get("/")
    assert res.status_code == 200
    assert b"AI career coach" in res.data


def test_register_creates_student_and_logs_in(client, db):
    res = register(client)
    assert res.status_code == 302 and "/profile" in res.headers["Location"]
    user = User.query.filter_by(email="new@test.com").one()
    assert user.role == User.ROLE_STUDENT
    assert user.password_hash != "Secret123" and user.check_password("Secret123")
    assert client.get("/dashboard").status_code == 200


def test_register_email_is_case_insensitive_and_unique(client, student):
    res = register(client, email="STUDENT@test.com")
    assert res.status_code == 200
    assert b"already exists" in res.data
    assert User.query.filter_by(email="student@test.com").count() == 1


def test_register_rejects_weak_password(client):
    res = register(client, password="short")
    assert res.status_code == 200
    assert b"at least 8 characters" in res.data
    assert User.query.filter_by(email="new@test.com").first() is None


def test_register_rejects_mismatched_passwords(client):
    res = register(client, password="Secret123", confirm="Secret999")
    assert b"Passwords must match" in res.data


def test_login_with_wrong_password_fails(client, student):
    res = login(client, student.email, "WrongPass1")
    assert res.status_code == 200
    assert b"Invalid email or password" in res.data
    assert client.get("/dashboard").status_code == 302


def test_login_and_logout(client, student):
    assert login(client, student.email).status_code == 302
    assert client.get("/dashboard").status_code == 200
    client.post("/auth/logout")
    assert client.get("/dashboard").status_code == 302


def test_logout_requires_post(student_client):
    assert student_client.get("/auth/logout").status_code == 405


def test_deactivated_user_cannot_login(client, db):
    user = make_user(email="off@test.com")
    user.is_active_account = False
    db.session.commit()
    res = login(client, "off@test.com")
    assert b"deactivated" in res.data


def test_protected_pages_redirect_anonymous_users(client):
    for url in ["/dashboard", "/profile", "/resume/", "/interview/", "/career/", "/career/roadmaps",
                "/jobs/", "/jobs/skill-gap", "/admin/"]:
        res = client.get(url)
        assert res.status_code == 302, url
        assert "/auth/login" in res.headers["Location"]


def test_student_cannot_access_admin(student_client):
    for url in ["/admin/", "/admin/users", "/admin/jobs", "/admin/skills", "/admin/activity", "/admin/jobs/new"]:
        assert student_client.get(url).status_code == 403, url


def test_admin_cannot_use_student_tools(admin_client):
    assert admin_client.get("/resume/").status_code == 403
    # Admin landing on /dashboard is redirected to the admin area
    assert "/admin" in admin_client.get("/dashboard").headers["Location"]


def test_login_next_parameter_blocks_open_redirect(client, student):
    res = client.post("/auth/login?next=https://evil.example.com/",
                      data={"email": student.email, "password": PASSWORD})
    assert res.headers["Location"].endswith("/dashboard")
    client.post("/auth/logout")
    res = client.post("/auth/login?next=/jobs/", data={"email": student.email, "password": PASSWORD})
    assert res.headers["Location"].endswith("/jobs/")


def test_profile_update_and_skills(student_client, student, db):
    res = student_client.post("/profile", data={
        "profile-full_name": "Updated Name", "profile-education_level": "Bachelor's",
        "profile-field_of_study": "CS", "profile-interests": "web", "profile-submit": "y"})
    assert res.status_code == 302
    db.session.refresh(student)
    assert student.full_name == "Updated Name" and student.field_of_study == "CS"

    student_client.post("/profile/skills", data={"skill-name": "python", "skill-proficiency": "advanced"})
    student_client.post("/profile/skills", data={"skill-name": "Brand New Skill", "skill-proficiency": "beginner"})
    db.session.refresh(student)
    names = sorted(student.skill_names())
    assert names == ["Brand New Skill", "Python"]  # "python" matched the existing catalogue skill


def test_cannot_delete_another_users_skill(client, student, other_student, db):
    from app.models import Skill, UserSkill
    skill = Skill.query.filter_by(name="Python").one()
    us = UserSkill(user_id=other_student.id, skill_id=skill.id)
    db.session.add(us)
    db.session.commit()
    login(client, student.email)
    assert client.post(f"/profile/skills/{us.id}/delete").status_code == 404
    assert db.session.get(UserSkill, us.id) is not None


def test_change_password(student_client, student, db):
    res = student_client.post("/profile", data={"pw-current_password": PASSWORD, "pw-new_password": "NewPass456",
                                                "pw-confirm_password": "NewPass456", "pw-submit": "y"})
    assert res.status_code == 302
    db.session.refresh(student)
    assert student.check_password("NewPass456")


def test_security_headers(client):
    res = client.get("/")
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["X-Content-Type-Options"] == "nosniff"


def test_csrf_enforced_when_enabled(app, student):
    app.config["WTF_CSRF_ENABLED"] = True
    c = app.test_client()
    res = c.post("/auth/login", data={"email": student.email, "password": PASSWORD})
    assert res.status_code == 400
