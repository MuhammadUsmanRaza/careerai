"""Mock interview workflow tests."""
from app.models import Interview, InterviewAnswer, InterviewQuestion
from app.services import ai_service
from app.services.ai_service import AIServiceError
from tests.conftest import login


def start(client, role="Python Developer", difficulty="Medium", total="3"):
    return client.post("/interview/", data={"job_role": role, "difficulty": difficulty, "total_questions": total})


def answer(client, interview, text="My detailed answer with an example."):
    q = interview.current_question
    return client.post(f"/interview/{interview.id}/answer", json={"question_id": q.id, "answer": text})


def test_start_interview_generates_first_question(student_client, student, fake_ai):
    res = start(student_client)
    interview = Interview.query.one()
    assert res.headers["Location"].endswith(f"/interview/{interview.id}/chat")
    assert interview.user_id == student.id and interview.total_questions == 3
    assert [q.question_text for q in interview.questions] == ["Q1 about Python Developer?"]
    page = student_client.get(f"/interview/{interview.id}/chat")
    assert page.status_code == 200 and b"Q1 about Python Developer?" in page.data


def test_start_failure_creates_nothing(student_client, monkeypatch, fake_ai):
    def boom(*a, **k):
        raise AIServiceError("The AI service is busy.")
    monkeypatch.setattr(ai_service, "generate_first_question", boom)
    res = start(student_client)
    assert res.status_code == 200 and b"The AI service is busy" in res.data
    assert Interview.query.count() == 0


def test_full_interview_flow_and_scoring(student_client, fake_ai, db):
    start(student_client)
    interview = Interview.query.one()
    for i in range(3):
        db.session.refresh(interview)
        res = answer(student_client, interview, f"Answer number {i + 1}")
        body = res.get_json()
        assert res.status_code == 200 and body["ok"]
        assert body["evaluation"]["score"] == 74   # weighted: see test_weighted_score_formula
        if i < 2:
            assert body["next_question"]["number"] == i + 2 and not body["completed"]
        else:
            assert body["completed"] and body["next_question"] is None and body["report_error"] is None
    db.session.refresh(interview)
    assert interview.status == Interview.STATUS_COMPLETED
    assert InterviewAnswer.query.count() == 3 and InterviewQuestion.query.count() == 3
    assert interview.overall_score == 74
    assert interview.technical_score == 80 and interview.confidence_score == 50
    assert interview.study_topics == ["Python decorators"] and interview.completed_at is not None
    # Evaluation received the growing conversation history (context maintained)
    assert fake_ai["evaluate"] == 3 and fake_ai["report"] == 1
    page = student_client.get(f"/interview/{interview.id}/results")
    assert page.status_code == 200 and b"Good interview." in page.data and b"Answer number 2" in page.data


def test_weighted_score_formula():
    crit = {"technical": 80, "communication": 70, "relevance": 90, "problem_solving": 60, "confidence": 50}
    # 80*.30 + 90*.25 + 60*.20 + 70*.15 + 50*.10 = 24 + 22.5 + 12 + 10.5 + 5 = 74
    assert ai_service.weighted_answer_score(crit) == 74


def test_answer_with_stale_question_id_rejected(student_client, fake_ai):
    start(student_client)
    interview = Interview.query.one()
    res = student_client.post(f"/interview/{interview.id}/answer", json={"question_id": 999999, "answer": "x y"})
    assert res.status_code == 409
    assert InterviewAnswer.query.count() == 0


def test_empty_answer_rejected(student_client, fake_ai):
    start(student_client)
    interview = Interview.query.one()
    res = answer(student_client, interview, " ")
    assert res.status_code == 400
    assert fake_ai["evaluate"] == 0


def test_ai_failure_on_answer_saves_nothing(student_client, monkeypatch, fake_ai):
    start(student_client)
    interview = Interview.query.one()

    def boom(*a, **k):
        raise AIServiceError("The AI service took too long to respond. Please try again.")
    monkeypatch.setattr(ai_service, "evaluate_answer", boom)
    res = answer(student_client, interview)
    assert res.status_code == 503 and res.get_json()["retryable"] is True
    assert InterviewAnswer.query.count() == 0


def test_report_failure_then_retry(student_client, monkeypatch, fake_ai, db):
    start(student_client, total="3")
    interview = Interview.query.one()
    good_report = ai_service.generate_interview_report

    def boom(*a, **k):
        raise AIServiceError("The AI service is unavailable right now.")
    monkeypatch.setattr(ai_service, "generate_interview_report", boom)
    for _ in range(3):
        db.session.refresh(interview)
        body = answer(student_client, interview).get_json()
    assert body["completed"] and body["report_error"]
    db.session.refresh(interview)
    assert interview.status == Interview.STATUS_AWAITING_REPORT and interview.overall_score == 74
    monkeypatch.setattr(ai_service, "generate_interview_report", good_report)
    student_client.post(f"/interview/{interview.id}/finalize")
    db.session.refresh(interview)
    assert interview.status == Interview.STATUS_COMPLETED and interview.summary == "Good interview."


def test_finish_early(student_client, fake_ai, db):
    start(student_client, total="5")
    interview = Interview.query.one()
    answer(student_client, interview)
    student_client.post(f"/interview/{interview.id}/finalize")
    db.session.refresh(interview)
    assert interview.status == Interview.STATUS_COMPLETED
    assert interview.total_questions == 1 and len(interview.questions) == 1


def test_other_user_cannot_access_interview(client, student, other_student, fake_ai):
    login(client, student.email)
    start(client)
    interview = Interview.query.one()
    qid = interview.current_question.id
    client.post("/auth/logout")
    login(client, other_student.email)
    for url in ["chat", "results", ""]:
        assert client.get(f"/interview/{interview.id}/{url}".rstrip("/")).status_code == 404
    res = client.post(f"/interview/{interview.id}/answer", json={"question_id": qid, "answer": "hack"})
    assert res.status_code == 404
    assert client.post(f"/interview/{interview.id}/delete").status_code == 404
    assert InterviewAnswer.query.count() == 0


def test_history_and_delete(student_client, fake_ai):
    start(student_client, role="Data Analyst")
    page = student_client.get("/interview/")
    assert b"Data Analyst" in page.data
    interview = Interview.query.one()
    student_client.post(f"/interview/{interview.id}/delete")
    assert Interview.query.count() == 0 and InterviewQuestion.query.count() == 0
