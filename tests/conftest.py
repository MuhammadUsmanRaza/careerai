"""Shared pytest fixtures.

Tests run against an in-memory SQLite database (the SQLAlchemy models are
database-portable) with CSRF disabled. Gemini calls are replaced with
deterministic fakes at the ai_service boundary; ai_service's own parsing,
validation and error handling are tested separately in test_ai_service.py.
"""
import io
import os
import sys

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from app import create_app  # noqa: E402
from app.cli import create_admin_account, seed_demo_data  # noqa: E402
from app.models import User  # noqa: E402
from app.services import ai_service  # noqa: E402
from extensions import db as _db  # noqa: E402

PASSWORD = "Password123"


@pytest.fixture()
def app(tmp_path):
    app = create_app("testing")

    # The fixture keeps one app context open, so Flask's ``g`` would otherwise be shared by every request and
    # Flask-Login's cached user (g._login_user) would leak between test clients. Production gets a fresh ``g``
    # per request; mirror that.
    @app.teardown_request
    def _forget_cached_user(_exc):
        from flask import g
        g.pop("_login_user", None)
        g.pop("_skill_index", None)   # per-request cache in recommendation_service

    app.config["UPLOAD_FOLDER"] = str(tmp_path)
    app.config["GENERATED_FOLDER"] = str(tmp_path / "generated")
    os.makedirs(app.config["GENERATED_FOLDER"], exist_ok=True)
    with app.app_context():
        _db.create_all()
        seed_demo_data()
        ai_service.reset_rate_limits()
        from app.auth import throttle
        throttle.reset_all()
        yield app
        _db.session.remove()
        _db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def db(app):
    return _db


def make_user(email="student@test.com", name="Test Student", password=PASSWORD, role=User.ROLE_STUDENT):
    user = User(full_name=name, email=email, role=role)
    user.set_password(password)
    _db.session.add(user)
    _db.session.commit()
    return user


def login(client, email, password=PASSWORD):
    return client.post("/auth/login", data={"email": email, "password": password}, follow_redirects=False)


@pytest.fixture()
def student(app):
    return make_user()


@pytest.fixture()
def other_student(app):
    return make_user(email="other@test.com", name="Other Person")


@pytest.fixture()
def student_client(client, student):
    login(client, student.email)
    return client


@pytest.fixture()
def admin_client(app, client):
    create_admin_account("admin@test.com", PASSWORD, "Admin User")
    login(client, "admin@test.com")
    return client


# ---------------------------------------------------------------------------
# Test files
# ---------------------------------------------------------------------------
RESUME_TEXT = (
    "Ayesha Khan - Computer Science Student. Email ayesha@example.com. "
    "Skills: Python, Flask, SQL, Git, HTML, CSS, JavaScript. "
    "Projects: Built a student portal web application with Flask and MySQL used by 200 students. "
    "Education: BS Computer Science, expected 2026. Experience: Teaching assistant for programming fundamentals."
)


def make_docx_bytes(text=RESUME_TEXT):
    import docx
    document = docx.Document()
    for part in text.split(". "):
        document.add_paragraph(part)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def make_pdf_bytes(text=RESUME_TEXT):
    """Build a minimal, valid single-page PDF containing ``text``."""
    lines = [text[i:i + 80] for i in range(0, len(text), 80)]
    stream_parts = ["BT /F1 11 Tf 50 750 Td 14 TL"]
    for line in lines:
        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream_parts.append(f"({safe}) Tj T*")
    stream_parts.append("ET")
    stream = "\n".join(stream_parts).encode("latin-1")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets:
        out.write(f"{off:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode())
    return out.getvalue()


# ---------------------------------------------------------------------------
# Deterministic AI fakes (used only in tests)
# ---------------------------------------------------------------------------
FAKE_RESUME_RESULT = {
    "overall_score": 72,
    "summary": "Solid student resume with relevant projects.",
    "section_scores": {"content": 70, "formatting": 80, "skills": 75, "experience": 60, "education": 85, "impact": 65},
    "strengths": ["Relevant Flask project", "Clear skills section"],
    "weaknesses": ["Few quantified achievements"],
    "missing_skills": ["Docker", "REST APIs"],
    "improvements": ["Quantify project impact"],
    "recommended_roles": [{"title": "Junior Python Developer", "reason": "Python and Flask projects", "fit_score": 80}],
    "detected_skills": ["Python", "Flask", "SQL", "Git"],
}


@pytest.fixture()
def fake_ai(monkeypatch):
    """Replace Gemini-backed functions with deterministic fakes and record calls."""
    calls = {"resume": 0, "question": 0, "evaluate": 0, "report": 0, "careers": 0, "roadmap": 0}

    def analyze_resume(text, target_role=None, user_id=None):
        calls["resume"] += 1
        assert len(text) > 50
        return dict(FAKE_RESUME_RESULT)

    def generate_first_question(role, difficulty, total, skills=None, user_id=None):
        calls["question"] += 1
        return {"question": f"Q1 about {role}?", "type": "technical"}

    def evaluate_answer(role, difficulty, total, history, question, answer, next_number=None, user_id=None):
        calls["evaluate"] += 1
        crit = {"technical": 80, "communication": 70, "relevance": 90, "problem_solving": 60, "confidence": 50}
        ev = {**crit, "score": ai_service.weighted_answer_score(crit), "feedback": "Good answer.",
              "strengths": ["clear"], "improvements": ["add example"]}
        nxt = {"question": f"Q{next_number} follow-up?", "type": "behavioral"} if next_number else None
        return {"evaluation": ev, "next_question": nxt}

    def generate_interview_report(role, difficulty, turns, overall, user_id=None):
        calls["report"] += 1
        return {"summary": "Good interview.", "strengths": ["Relevance"], "weaknesses": ["Confidence"],
                "improvement_areas": ["Be decisive"], "study_topics": ["Python decorators"]}

    def recommend_careers(profile, user_id=None):
        calls["careers"] += 1
        return [
            {"title": "Python Developer", "match_score": 85, "reason": "Strong Python skills.",
             "required_skills": ["Python", "Flask", "Docker"], "skills_to_develop": ["Docker"],
             "resources": ["Official Python Tutorial"], "outlook": "Growing demand."},
            {"title": "Data Analyst", "match_score": 60, "reason": "Interest in data.",
             "required_skills": ["SQL", "Excel"], "skills_to_develop": ["Excel"], "resources": [], "outlook": ""},
        ]

    def generate_roadmap(target_role, current_skills, missing_skills, hours, user_id=None):
        calls["roadmap"] += 1
        return {"summary": "A 3-stage plan.", "stages": {
            "beginner": [{"title": "Learn Docker basics", "description": "Containers", "skill": "Docker",
                          "weeks": 2, "resources": ["Docker Curriculum"]}],
            "intermediate": [{"title": "Build REST APIs", "description": "", "skill": "REST APIs", "weeks": 3,
                              "resources": []}],
            "advanced": [{"title": "Deploy to AWS", "description": "", "skill": "AWS", "weeks": 4, "resources": []}],
        }}

    def improve_resume_text(field, mode, text, context, user_id=None):
        calls["improve"] = calls.get("improve", 0) + 1
        suggestion = text.strip().capitalize() + " (improved)"
        return {"suggestion": suggestion, "notes": ["Add a measurable result if you know it."],
                "new_numbers": ai_service.find_new_numbers(text, suggestion)}

    def suggest_resume_skills(resume_text, existing, target_role=None, user_id=None):
        calls["skills"] = calls.get("skills", 0) + 1
        return [{"name": "Python", "category": "technical", "evidence": "already listed"},
                {"name": "REST APIs", "category": "technical", "evidence": "Built a REST API in the project"}]

    for name, fn in list(locals().items()):
        if callable(fn) and hasattr(ai_service, name):
            monkeypatch.setattr(ai_service, name, fn)
    return calls
