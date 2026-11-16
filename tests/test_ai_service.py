"""Tests for the Gemini service layer: parsing, validation, errors, limits.

A fake client object replaces the network call, so these tests exercise the
real prompt -> response -> parse -> validate pipeline in ai_service.py.
"""
import json
from types import SimpleNamespace

import pytest

from app.services import ai_service
from app.services.ai_service import AIServiceError


class FakeModels:
    def __init__(self, responses):
        self.responses = list(responses)
        self.prompts = []

    def generate_content(self, model, contents, config):
        self.prompts.append(contents)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return SimpleNamespace(text=item)


def use_fake(monkeypatch, *responses):
    models = FakeModels(responses)
    monkeypatch.setattr(ai_service, "_get_client", lambda: SimpleNamespace(models=models))
    return models


def test_parse_json_with_code_fences():
    assert ai_service.parse_json_response('```json\n{"a": 1}\n```') == {"a": 1}
    assert ai_service.parse_json_response('Here you go: {"a": 2} thanks') == {"a": 2}
    with pytest.raises(ValueError):
        ai_service.parse_json_response("")


def test_missing_api_key_gives_clear_error(app):
    app.config["GEMINI_API_KEY"] = ""
    with pytest.raises(AIServiceError) as exc:
        ai_service.analyze_resume("x" * 200)
    assert "not configured" in exc.value.message and exc.value.retryable is False


def test_placeholder_api_key_rejected(app):
    app.config["GEMINI_API_KEY"] = "your-gemini-api-key"
    with pytest.raises(AIServiceError):
        ai_service.recommend_careers({"Skills": "Python"})


def test_resume_analysis_validation_and_clamping(app, monkeypatch):
    payload = {"overall_score": 140, "summary": "ok", "section_scores": {"content": -5, "skills": "88"},
               "strengths": "single string", "weaknesses": ["a", "", None], "missing_skills": [{"name": "Docker"}],
               "improvements": ["x"], "recommended_roles": ["Developer", {"title": "Analyst", "fit_score": 70}],
               "detected_skills": ["Python"]}
    models = use_fake(monkeypatch, json.dumps(payload))
    result = ai_service.analyze_resume("Resume text " * 20, "Developer", user_id=1)
    assert result["overall_score"] == 100
    assert result["section_scores"] == {"content": 0, "skills": 88}
    assert result["strengths"] == ["single string"] and result["weaknesses"] == ["a"]
    assert result["missing_skills"] == ["Docker"]
    assert result["recommended_roles"][1] == {"title": "Analyst", "reason": "", "fit_score": 70}
    # untrusted resume text is wrapped in delimiters in the prompt
    assert "<<<RESUME_START>>>" in models.prompts[0]


def test_invalid_json_retried_once_then_error(app, monkeypatch):
    use_fake(monkeypatch, "not json", '{"no_score": true}')
    with pytest.raises(AIServiceError) as exc:
        ai_service.analyze_resume("Resume " * 30)
    assert "unexpected response format" in exc.value.message


def test_invalid_then_valid_json_succeeds(app, monkeypatch):
    use_fake(monkeypatch, "garbage", json.dumps({"question": "Tell me about yourself", "type": "behavioral"}))
    q = ai_service.generate_first_question("Developer", "Easy", 3)
    assert q == {"question": "Tell me about yourself", "type": "behavioral"}


def test_sdk_errors_are_translated(app, monkeypatch):
    from google.genai import errors
    use_fake(monkeypatch, errors.ServerError(503, {"error": {"message": "overloaded"}}))
    with pytest.raises(AIServiceError) as exc:
        ai_service.generate_first_question("Dev", "Easy", 3)
    assert "temporarily unavailable" in exc.value.message

    use_fake(monkeypatch, errors.ClientError(429, {"error": {"message": "quota"}}))
    with pytest.raises(AIServiceError) as exc:
        ai_service.generate_first_question("Dev", "Easy", 3)
    assert "busy" in exc.value.message


def test_timeout_is_translated(app, monkeypatch):
    class ReadTimeout(Exception):
        pass
    use_fake(monkeypatch, ReadTimeout("timed out"))
    with pytest.raises(AIServiceError) as exc:
        ai_service.generate_first_question("Dev", "Easy", 3)
    assert "too long" in exc.value.message


def test_evaluate_answer_computes_weighted_score(app, monkeypatch):
    payload = {"evaluation": {"technical": 100, "communication": 100, "relevance": 100, "problem_solving": 0,
                              "confidence": 0, "feedback": "fine", "strengths": [], "improvements": ["more"]},
               "next_question": {"question": "Next?", "type": "situational"}}
    models = use_fake(monkeypatch, json.dumps(payload))
    result = ai_service.evaluate_answer("Dev", "Hard", 3, [{"question": "Q1", "answer": "A1"}], "Q2", "my answer",
                                        next_number=3)
    assert result["evaluation"]["score"] == 70     # 30 + 15 + 25
    assert result["next_question"] == {"question": "Next?", "type": "situational"}
    assert "Q1: Q1" in models.prompts[0] and "A1: A1" in models.prompts[0]   # conversation context included


def test_evaluate_last_answer_has_no_next_question(app, monkeypatch):
    payload = {"evaluation": {"technical": 50, "communication": 50, "relevance": 50, "problem_solving": 50,
                              "confidence": 50, "feedback": "ok"}, "next_question": None}
    use_fake(monkeypatch, json.dumps(payload))
    result = ai_service.evaluate_answer("Dev", "Easy", 3, [], "Q3", "answer", next_number=None)
    assert result["next_question"] is None and result["evaluation"]["score"] == 50


def test_roadmap_validation(app, monkeypatch):
    payload = {"summary": "plan", "stages": {"beginner": [{"title": "Basics", "weeks": 40, "skill": "Python"}],
                                             "intermediate": [], "advanced": [{"title": "Adv", "weeks": "x"}]}}
    use_fake(monkeypatch, json.dumps(payload))
    result = ai_service.generate_roadmap("Dev", [], ["Python"], "10")
    assert result["stages"]["beginner"][0]["weeks"] == 12      # clamped
    assert result["stages"]["advanced"][0]["weeks"] == 1       # invalid → default


def test_empty_career_list_is_error(app, monkeypatch):
    use_fake(monkeypatch, json.dumps({"careers": []}), json.dumps({"careers": []}))
    with pytest.raises(AIServiceError):
        ai_service.recommend_careers({"Skills": "Python"})


def test_rate_limit(app, monkeypatch):
    app.config["AI_REQUESTS_PER_10_MIN"] = 2
    ai_service.reset_rate_limits()
    q = json.dumps({"question": "Q?", "type": "technical"})
    use_fake(monkeypatch, q, q, q)
    ai_service.generate_first_question("Dev", "Easy", 3, user_id=42)
    ai_service.generate_first_question("Dev", "Easy", 3, user_id=42)
    with pytest.raises(AIServiceError) as exc:
        ai_service.generate_first_question("Dev", "Easy", 3, user_id=42)
    assert "limit" in exc.value.message
    ai_service.generate_first_question("Dev", "Easy", 3, user_id=7)   # other users unaffected
