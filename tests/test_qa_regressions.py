"""Regression tests for defects found during the deep QA pass."""
import io

from app.models import GeneratedResume, Interview, InterviewAnswer, Resume
from app.services import ai_service
from tests.conftest import PASSWORD, login, make_docx_bytes
from tests.test_builder import PAYLOAD


def test_login_is_throttled_after_repeated_failures(client, student, app):
    app.config["LOGIN_MAX_ATTEMPTS"] = 5
    for _ in range(5):
        assert client.post("/auth/login", data={"email": student.email, "password": "Wrong1234"}).status_code == 200
    locked = client.post("/auth/login", data={"email": student.email, "password": PASSWORD})
    assert locked.status_code == 429 and b"Too many failed login attempts" in locked.data
    assert client.get("/dashboard").status_code == 302          # correct password refused while locked
    # a different account from the same IP is unaffected
    from tests.conftest import make_user
    make_user(email="second@test.com")
    assert login(client, "second@test.com").status_code == 302


def test_successful_login_resets_failure_count(client, student, app):
    app.config["LOGIN_MAX_ATTEMPTS"] = 3
    for _ in range(2):
        client.post("/auth/login", data={"email": student.email, "password": "Wrong1234"})
    assert login(client, student.email).status_code == 302
    client.post("/auth/logout")
    for _ in range(2):
        client.post("/auth/login", data={"email": student.email, "password": "Wrong1234"})
    assert login(client, student.email).status_code == 302


def test_next_parameter_rejects_backslash_and_control_chars(client, student):
    for bad in ["/\evil.example.com", "/%0d%0aSet-Cookie:x", "\\evil.com"]:
        res = client.post(f"/auth/login?next={bad}", data={"email": student.email, "password": PASSWORD})
        assert res.headers["Location"].endswith("/dashboard"), bad
        client.post("/auth/logout")


def test_login_redirect_returns_user_to_original_page(client, student):
    res = client.get("/jobs/skill-gap?job_id=1")
    assert "next=%2Fjobs%2Fskill-gap" in res.headers["Location"]
    nxt = res.headers["Location"].split("next=")[1]
    from urllib.parse import unquote
    res = client.post(f"/auth/login?next={nxt}", data={"email": student.email, "password": PASSWORD})
    assert unquote(res.headers["Location"]).endswith("/jobs/skill-gap?job_id=1")


def test_expired_session_gets_json_401_on_api_calls(client):
    for url in ["/interview/1/answer", "/builder/1/save", "/career/roadmaps/items/1/toggle"]:
        res = client.post(url, json={})
        assert res.status_code == 401 and res.is_json, url
        assert "session has expired" in res.get_json()["error"]


def test_concurrent_answer_returns_409_not_500(student_client, db, fake_ai, monkeypatch):
    student_client.post("/interview/", data={"job_role": "Dev", "difficulty": "Easy", "total_questions": "3"})
    interview = Interview.query.one()
    question = interview.current_question
    original = ai_service.evaluate_answer

    def racing(*args, **kwargs):     # another tab saves an answer while the AI is evaluating ours
        db.session.add(InterviewAnswer(question_id=question.id, answer_text="other tab", score=1, technical_score=1,
                                       communication_score=1, relevance_score=1, problem_solving_score=1,
                                       confidence_score=1))
        db.session.commit()
        return original(*args, **kwargs)
    monkeypatch.setattr(ai_service, "evaluate_answer", racing)
    res = student_client.post(f"/interview/{interview.id}/answer",
                              json={"question_id": question.id, "answer": "my answer"})
    assert res.status_code == 409 and "another tab" in res.get_json()["error"]
    assert InterviewAnswer.query.count() == 1


def test_long_upload_filename_fits_database_column(student_client, fake_ai):
    student_client.post("/resume/", data={"resume": (io.BytesIO(make_docx_bytes()), "a" * 300 + ".docx")},
                        content_type="multipart/form-data")
    name = Resume.query.one().original_filename
    assert len(name) <= 255 and name.endswith(".docx")


def test_method_not_allowed_uses_custom_page(client):
    res = client.get("/auth/logout")
    assert res.status_code == 405 and b"Action not allowed" in res.data


def test_pdf_download_does_not_leave_stale_flash(student_client):
    student_client.post("/builder/new", data={"template": "modern", "title": "CV"})
    resume = GeneratedResume.query.one()
    student_client.post(f"/builder/{resume.id}/save", json=PAYLOAD)
    student_client.post(f"/builder/{resume.id}/pdf", data={"download": "1"})
    student_client.get(f"/builder/{resume.id}/download").close()
    assert b"PDF generated." not in student_client.get("/jobs/").data


def test_analysing_empty_built_resume_gives_helpful_message(student_client, fake_ai):
    student_client.post("/builder/new", data={"template": "modern", "title": "CV"})
    resume = GeneratedResume.query.one()
    res = student_client.post(f"/builder/{resume.id}/analyze", follow_redirects=True)
    assert b"needs more content" in res.data and b"Scanned" not in res.data
    assert Resume.query.count() == 0


def test_referrer_redirects_stay_on_site(admin_client, student):
    res = admin_client.post(f"/admin/users/{student.id}/toggle", headers={"Referer": "https://evil.example.com/x"})
    assert res.headers["Location"].endswith("/admin/users")
    res = admin_client.post(f"/admin/users/{student.id}/toggle",
                            headers={"Referer": f"http://localhost/admin/users/{student.id}?a=1"})
    assert res.headers["Location"].endswith(f"/admin/users/{student.id}?a=1")


def test_production_requires_secret_key(monkeypatch):
    import pytest
    from app import create_app
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        create_app("production")


def test_builder_timestamps_use_microsecond_precision_on_mysql():
    from sqlalchemy.dialects import mysql
    from sqlalchemy.schema import CreateTable
    ddl = str(CreateTable(GeneratedResume.__table__).compile(dialect=mysql.dialect()))
    assert "content_updated_at DATETIME(6)" in ddl and "pdf_generated_at DATETIME(6)" in ddl


def test_ai_validators_never_raise_unexpected_exceptions():
    """Fuzz: every malformed shape must raise ValueError/KeyError/TypeError (handled as 'invalid output')."""
    import copy
    import json
    weird = [None, 0, -5, 1e309, float("nan"), "", "abc", [], [1, "x"], {}, {"a": 1}, True, [{"name": None}],
             {"title": {"x": 1}}, [[]]]
    base = {"overall_score": 50, "summary": "s", "question": "q",
            "evaluation": {**{k: 50 for k in ai_service.INTERVIEW_WEIGHTS}, "feedback": "f"},
            "next_question": {"question": "n"}, "careers": [{"title": "t", "match_score": 5, "reason": "r"}],
            "stages": {"beginner": [{"title": "t"}]}, "suggestion": "x", "skills": [{"name": "n"}],
            "section_scores": {"content": 5}, "recommended_roles": [{"title": "t"}]}
    paths = [("overall_score",), ("section_scores",), ("section_scores", "content"), ("recommended_roles",),
             ("question",), ("next_question",), ("evaluation",), ("evaluation", "technical"), ("careers",),
             ("stages",), ("stages", "beginner"), ("suggestion",), ("notes",), ("skills",), ("strengths",)]
    validators = [ai_service._validate_resume, ai_service._validate_question, ai_service._validate_evaluation(True),
                  ai_service._validate_report, ai_service._validate_careers, ai_service._validate_roadmap,
                  ai_service._validate_improvement, ai_service._validate_skill_suggestions]
    for fn in validators:
        for path in paths:
            for val in weird:
                data = copy.deepcopy(base)
                target = data
                for key in path[:-1]:
                    target = target[key]
                target[path[-1]] = val
                data = json.loads(json.dumps(data, allow_nan=True))
                try:
                    fn(data)
                except (ValueError, KeyError, TypeError):
                    pass


def test_infinite_score_from_model_is_handled_gracefully(app, monkeypatch):
    from types import SimpleNamespace
    import pytest
    responses = iter(['{"overall_score": Infinity, "summary": "x"}'] * 2)
    monkeypatch.setattr(ai_service, "_get_client", lambda: SimpleNamespace(models=SimpleNamespace(
        generate_content=lambda **kw: SimpleNamespace(text=next(responses)))))
    with pytest.raises(ai_service.AIServiceError, match="unexpected response format"):
        ai_service.analyze_resume("resume text " * 20)
