"""Regression tests for defects found during the second deep QA pass (see docs/TEST_REPORT.md §7)."""
import os

from app.models import GeneratedResume, Interview, Skill
from app.services import pdf_service, resume_service
from app.services.recommendation_service import get_or_create_skill, normalize
from tests.conftest import PASSWORD, login
from tests.test_builder import PAYLOAD

NEW_PASSWORD = "NewPassword456"


def _new_built_resume(client):
    client.post("/builder/new", data={"template": "modern", "title": "T"})
    return GeneratedResume.query.order_by(GeneratedResume.id.desc()).first()


def test_password_change_signs_out_other_sessions(app, student):
    laptop, phone = app.test_client(), app.test_client()
    login(laptop, student.email)
    phone.post("/auth/login", data={"email": student.email, "password": PASSWORD, "remember": "y"})
    assert phone.get("/dashboard").status_code == 200

    res = laptop.post("/profile", data={"pw-current_password": PASSWORD, "pw-new_password": NEW_PASSWORD,
                                        "pw-confirm_password": NEW_PASSWORD, "pw-submit": "1"})
    assert res.status_code == 302
    assert laptop.get("/dashboard").status_code == 200        # the device that changed it stays signed in
    assert phone.get("/dashboard").status_code == 302         # session + remember-me cookie no longer valid
    assert login(phone, student.email, NEW_PASSWORD).headers["Location"].endswith("/dashboard")


def test_session_id_with_wrong_or_missing_fingerprint_is_rejected(app, student):
    c = app.test_client()
    for forged in [str(student.id), f"{student.id}:0000000000000000", "abc", ""]:
        with c.session_transaction() as sess:
            sess["_user_id"] = forged
            sess["_fresh"] = True
        assert c.get("/dashboard").status_code == 302, forged


def test_non_object_json_bodies_are_rejected_without_500(student_client, fake_ai):
    student_client.post("/interview/", data={"job_role": "Dev", "difficulty": "Easy", "total_questions": "3"})
    interview = Interview.query.one()
    built = _new_built_resume(student_client)
    for url in [f"/interview/{interview.id}/answer", f"/builder/{built.id}/ai/improve"]:
        for body in ([1, 2], "text", 42, None):
            res = student_client.post(url, json=body)
            assert res.status_code in (400, 409) and res.get_json()["ok"] is False, (url, body)


def test_builder_drops_object_values_instead_of_saving_their_repr(student_client):
    built = _new_built_resume(student_client)
    personal = {**PAYLOAD["personal"], "full_name": {"x": 1}, "phone": ["1", "2"]}
    res = student_client.post(f"/builder/{built.id}/save", json={**PAYLOAD, "personal": personal})
    assert res.status_code == 400                    # full name is required, so the object is not accepted
    personal["full_name"] = "Ayesha Khan"
    assert student_client.post(f"/builder/{built.id}/save", json={**PAYLOAD, "personal": personal}).status_code == 200
    resume = GeneratedResume.query.get(built.id)
    assert resume.full_name == "Ayesha Khan" and not resume.phone


def test_skill_names_compare_like_mysql_unicode_ci(app, db):
    # utf8mb4_unicode_ci treats these as equal, so the unique skills.name index would reject a second row
    assert normalize("Café Ops") == normalize("cafe ops") == normalize("CAFÉ  OPS")
    assert normalize("Straße") == normalize("strasse")
    first = get_or_create_skill("Résumé Writing")
    db.session.commit()
    assert get_or_create_skill("resume writing") is first
    assert Skill.query.filter(Skill.name.in_(["Résumé Writing", "resume writing"])).count() == 1


def test_file_delete_errors_never_fail_the_request(student_client, monkeypatch):
    built = _new_built_resume(student_client)
    student_client.post(f"/builder/{built.id}/save", json=PAYLOAD)
    assert student_client.post(f"/builder/{built.id}/pdf").status_code == 302

    def locked(path):  # what Windows raises while the old PDF is still open in a download
        raise PermissionError(32, "The process cannot access the file because it is being used", path)
    monkeypatch.setattr(os, "remove", locked)
    student_client.post(f"/builder/{built.id}/save", json={**PAYLOAD, "title": "Changed"})
    assert student_client.post(f"/builder/{built.id}/pdf").status_code == 302       # regenerate still works
    assert student_client.post(f"/builder/{built.id}/delete").status_code == 302    # delete still works
    assert GeneratedResume.query.get(built.id) is None
    pdf_service.delete_generated("x.pdf")
    resume_service.delete_file("x.pdf")


def test_unsupported_pdf_characters_produce_a_warning(student_client):
    built = _new_built_resume(student_client)
    personal = {**PAYLOAD["personal"], "summary": "Builds web apps 🚀 and speaks 中文."}
    student_client.post(f"/builder/{built.id}/save", json={**PAYLOAD, "personal": personal})
    page = student_client.post(f"/builder/{built.id}/pdf", follow_redirects=True).get_data(as_text=True)
    assert "cannot be shown with the PDF fonts" in page
