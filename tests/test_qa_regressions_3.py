"""Regression tests for the third deep QA pass (see docs/TEST_REPORT.md §8)."""
from datetime import datetime

from sqlalchemy import event

from app.models import GeneratedResume, Interview, Resume, ResumeAnalysis, Skill, UserSkill
from tests.conftest import login


def _queries_for(client, db, url):
    count = [0]

    def before(*_a, **_k):
        count[0] += 1
    event.listen(db.engine, "before_cursor_execute", before)
    try:
        assert client.get(url).status_code == 200
    finally:
        event.remove(db.engine, "before_cursor_execute", before)
    return count[0]


def _add_history(db, user, n, offset):
    for i in range(offset, offset + n):
        r = Resume(user_id=user.id, original_filename=f"r{i}.pdf", stored_filename=f"{i:032d}.pdf",
                   file_type="pdf", file_size=1000, extracted_text="x" * 200)
        db.session.add(r)
        db.session.flush()
        db.session.add(ResumeAnalysis(resume_id=r.id, user_id=user.id, overall_score=70, summary="s",
                                      missing_skills=["Docker"]))
        db.session.add(Interview(user_id=user.id, job_role="Dev", difficulty="Easy", total_questions=3,
                                 status=Interview.STATUS_COMPLETED, completed_at=datetime(2026, 11, 1),
                                 overall_score=70))
        db.session.add(GeneratedResume(user_id=user.id, title=f"T{i}", full_name="A", template_id=1))
    db.session.commit()


def test_list_pages_use_a_constant_number_of_queries(student_client, student, db):
    """N+1 guard: the query count must not grow with the amount of history."""
    for skill in Skill.query.limit(15).all():
        db.session.add(UserSkill(user_id=student.id, skill_id=skill.id))
    _add_history(db, student, 3, 0)
    pages = ["/dashboard", "/resume/", "/builder/", "/jobs/", "/career/", "/interview/"]
    small = {url: _queries_for(student_client, db, url) for url in pages}
    _add_history(db, student, 25, 100)
    large = {url: _queries_for(student_client, db, url) for url in pages}
    assert small == large, (small, large)
    assert large["/jobs/"] <= 6 and large["/dashboard"] <= 30


def test_admin_user_detail_query_count_is_bounded(admin_client, student, db):
    _add_history(db, student, 3, 0)
    small = _queries_for(admin_client, db, f"/admin/users/{student.id}")
    _add_history(db, student, 25, 100)
    assert _queries_for(admin_client, db, f"/admin/users/{student.id}") == small


def test_datetime_filter_emits_utc_time_element_for_local_conversion(app):
    fmt = app.jinja_env.filters["datetime"]
    html = str(fmt(datetime(2026, 11, 13, 10, 32, 3)))
    assert html == ('<time datetime="2026-11-13T10:32:03Z" data-utc>13 Nov 2026, 10:32 UTC</time>')
    assert fmt(None) == "—"


def test_create_admin_cli_uses_the_same_password_rule_as_registration(app):
    runner = app.test_cli_runner()
    app.config.update(ADMIN_EMAIL="boss@example.com", ADMIN_NAME="Boss")
    for weak in ["12345678", "abcdefgh", "Ab1"]:
        app.config["ADMIN_PASSWORD"] = weak
        result = runner.invoke(args=["create-admin"])
        assert result.exit_code != 0 and "letters and numbers" in result.output, weak
    app.config["ADMIN_PASSWORD"] = "Strong12345"
    result = runner.invoke(args=["create-admin"])
    assert result.exit_code == 0, result.output
    assert login(app.test_client(), "boss@example.com", "Strong12345").status_code == 302
