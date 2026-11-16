"""Resume upload, validation, extraction, AI analysis and privacy tests."""
import io
import os

from app.models import Resume, ResumeAnalysis
from app.services import ai_service, resume_service
from app.services.ai_service import AIServiceError
from tests.conftest import RESUME_TEXT, login, make_docx_bytes, make_pdf_bytes


def upload(client, data, filename, target_role=""):
    return client.post("/resume/", data={"resume": (io.BytesIO(data), filename), "target_role": target_role},
                       content_type="multipart/form-data")


def test_docx_text_extraction(app):
    path = os.path.join(app.config["UPLOAD_FOLDER"], "x.docx")
    with open(path, "wb") as f:
        f.write(make_docx_bytes())
    text = resume_service.extract_text("x.docx", "docx")
    assert "Flask" in text and "Teaching assistant" in text


def test_pdf_text_extraction(app):
    path = os.path.join(app.config["UPLOAD_FOLDER"], "x.pdf")
    with open(path, "wb") as f:
        f.write(make_pdf_bytes())
    text = resume_service.extract_text("x.pdf", "pdf")
    assert "Computer Science" in text and "Python" in text


def test_upload_docx_and_ai_analysis_saved(student_client, student, fake_ai, app):
    res = upload(student_client, make_docx_bytes(), "my resume.docx", "Python Developer")
    assert res.status_code == 302
    resume = Resume.query.filter_by(user_id=student.id).one()
    assert resume.original_filename == "my_resume.docx"          # sanitised
    assert resume.stored_filename != resume.original_filename    # random storage name
    assert os.path.exists(os.path.join(app.config["UPLOAD_FOLDER"], resume.stored_filename))
    assert "Flask" in resume.extracted_text and resume.target_role == "Python Developer"
    analysis = ResumeAnalysis.query.filter_by(resume_id=resume.id).one()
    assert analysis.overall_score == 72 and analysis.user_id == student.id
    assert analysis.missing_skills == ["Docker", "REST APIs"]
    page = student_client.get(f"/resume/{resume.id}")
    assert page.status_code == 200 and b"Relevant Flask project" in page.data


def test_upload_pdf(student_client, student, fake_ai):
    res = upload(student_client, make_pdf_bytes(), "cv.pdf")
    assert res.status_code == 302
    assert Resume.query.filter_by(user_id=student.id, file_type="pdf").count() == 1


def test_rejects_invalid_extension(student_client, fake_ai):
    upload(student_client, b"hello", "resume.txt")
    assert Resume.query.count() == 0
    assert fake_ai["resume"] == 0


def test_rejects_file_with_fake_extension(student_client, fake_ai):
    res = upload(student_client, b"MZ\x90\x00 this is not a pdf" * 20, "virus.pdf")
    assert res.status_code == 302
    assert Resume.query.count() == 0
    page = student_client.get("/resume/")
    assert b"not a valid PDF" in page.data


def test_rejects_oversized_file(student_client, fake_ai):
    big = b"%PDF" + b"0" * (5 * 1024 * 1024 + 10)
    res = upload(student_client, big, "big.pdf")
    assert res.status_code == 413
    assert Resume.query.count() == 0


def test_rejects_empty_resume_text(student_client, fake_ai):
    upload(student_client, make_docx_bytes("Hi"), "empty.docx")
    assert Resume.query.count() == 0
    assert b"Very little text" in student_client.get("/resume/").data


def test_ai_failure_keeps_resume_and_allows_retry(student_client, student, monkeypatch, fake_ai):
    def boom(*a, **k):
        raise AIServiceError("The AI service is temporarily unavailable. Please try again shortly.")
    monkeypatch.setattr(ai_service, "analyze_resume", boom)
    upload(student_client, make_docx_bytes(), "cv.docx")
    resume = Resume.query.one()
    assert ResumeAnalysis.query.count() == 0           # no fake result stored
    page = student_client.get(f"/resume/{resume.id}")
    assert b"temporarily unavailable" in page.data and b"Retry analysis" in page.data

    monkeypatch.setattr(ai_service, "analyze_resume", lambda *a, **k: {
        **__import__("tests.conftest", fromlist=["FAKE_RESUME_RESULT"]).FAKE_RESUME_RESULT})
    student_client.post(f"/resume/{resume.id}/analyze")
    assert ResumeAnalysis.query.filter_by(resume_id=resume.id).count() == 1


def test_import_detected_skills(student_client, student, fake_ai, db):
    upload(student_client, make_docx_bytes(), "cv.docx")
    resume = Resume.query.one()
    student_client.post(f"/resume/{resume.id}/import-skills")
    db.session.refresh(student)
    assert set(student.skill_names()) == {"Python", "Flask", "SQL", "Git"}


def test_other_users_cannot_access_resume(client, student, other_student, fake_ai):
    login(client, student.email)
    upload(client, make_docx_bytes(), "cv.docx")
    resume = Resume.query.one()
    client.post("/auth/logout")
    login(client, other_student.email)
    for url in [f"/resume/{resume.id}", f"/resume/{resume.id}/download"]:
        assert client.get(url).status_code == 404
    for url in [f"/resume/{resume.id}/analyze", f"/resume/{resume.id}/delete", f"/resume/{resume.id}/import-skills"]:
        assert client.post(url).status_code == 404
    assert Resume.query.count() == 1


def test_download_and_delete_own_resume(student_client, fake_ai, app):
    upload(student_client, make_docx_bytes(), "cv.docx")
    resume = Resume.query.one()
    stored = os.path.join(app.config["UPLOAD_FOLDER"], resume.stored_filename)
    res = student_client.get(f"/resume/{resume.id}/download")
    assert res.status_code == 200 and res.data[:2] == b"PK"
    res.close()
    student_client.post(f"/resume/{resume.id}/delete")
    assert Resume.query.count() == 0 and ResumeAnalysis.query.count() == 0
    assert not os.path.exists(stored)


def test_resume_text_constant_is_meaningful():
    assert len(RESUME_TEXT) > resume_service.MIN_TEXT_LENGTH
