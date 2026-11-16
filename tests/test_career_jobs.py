"""Career guidance, job matching, skill gap and learning roadmap tests."""
from app.models import CareerRecommendation, Job, LearningRoadmap, RoadmapItem, Skill, UserSkill
from app.services.recommendation_service import compare_skill_lists, match_job, normalize
from tests.conftest import login


def give_skills(db, user, *names):
    for name in names:
        skill = Skill.query.filter_by(name=name).one()
        db.session.add(UserSkill(user_id=user.id, skill_id=skill.id))
    db.session.commit()


# ---------------------------------------------------------------- matching
def test_match_algorithm_weights(app):
    job = Job.query.filter_by(title="Junior Python Developer").one()
    # required: Python, Flask, SQL, Git, REST APIs (2 pts each = 10); preferred: Docker, Software Testing (1 each = 2)
    result = match_job({"python", "flask", "docker"}, job)
    assert result["percent"] == round(100 * (2 + 2 + 1) / 12)  # 42
    assert {m["name"] for m in result["matched"]} == {"Python", "Flask", "Docker"}
    assert {m["name"] for m in result["missing"]} == {"SQL", "Git", "REST APIs", "Software Testing"}


def test_normalize_aliases():
    assert normalize(" JS ") == "javascript"
    assert normalize("ReactJS") == "react"
    assert normalize("Machine   Learning") == "machine learning"


def test_compare_skill_lists():
    gap = compare_skill_lists({"python", "sql"}, ["Python", "Docker", "SQL", "AWS"])
    assert gap == {"have": ["Python", "SQL"], "missing": ["Docker", "AWS"], "percent": 50}


def test_jobs_page_ranks_by_match(student_client, student, db):
    give_skills(db, student, "HTML", "CSS", "JavaScript", "Git", "Bootstrap")
    page = student_client.get("/jobs/")
    assert page.status_code == 200
    html = page.data.decode()
    # The internship requiring exactly these skills should be ranked first with 100%
    assert html.index("Web Development Intern") < html.index("Machine Learning Engineer")
    assert "100%" in html
    assert "Sample" in html  # sample listings are labelled


def test_jobs_search_and_filters(student_client):
    html = student_client.get("/jobs/?q=analyst").data.decode()
    assert "Data Analyst" in html and "Frontend Web Developer" not in html
    html = student_client.get("/jobs/?type=Internship").data.decode()
    assert "Web Development Intern" in html and "DevOps Engineer" not in html
    html = student_client.get("/jobs/?location=Karachi").data.decode()
    assert "UI/UX Designer" in html and "DevOps Engineer" not in html


def test_inactive_jobs_hidden(student_client, db):
    job = Job.query.filter_by(title="DevOps Engineer").one()
    job.is_active = False
    db.session.commit()
    assert b"DevOps Engineer" not in student_client.get("/jobs/").data
    assert student_client.get(f"/jobs/{job.id}").status_code == 404


def test_skill_gap_analysis(student_client, student, db):
    give_skills(db, student, "Python", "SQL")
    job = Job.query.filter_by(title="Data Analyst").one()
    page = student_client.get(f"/jobs/skill-gap?job_id={job.id}")
    html = page.data.decode()
    assert page.status_code == 200
    assert "Recommended skills to learn" in html
    assert "Pandas" in html and "pandas.pydata.org" in html  # verified catalogue resource shown
    # SQL 2 + Python 2 = 4 of (6 required*2 + 2 preferred*1 = 14) → 29%
    assert "29" in html


# ---------------------------------------------------------------- career guidance
def test_career_recommendations_saved(student_client, student, db, fake_ai):
    give_skills(db, student, "Python", "Flask")
    res = student_client.post("/career/", data={
        "education_level": "Bachelor's", "field_of_study": "Computer Science",
        "institution": "Test University", "interests": "Backend development", "career_goal": "Developer"})
    assert res.status_code == 302
    recs = CareerRecommendation.query.filter_by(user_id=student.id).all()
    assert len(recs) == 2 and len({r.batch_id for r in recs}) == 1
    db.session.refresh(student)
    assert student.field_of_study == "Computer Science"    # profile updated from form
    html = student_client.get("/career/").data.decode()
    assert "Python Developer" in html and "Strong Python skills." in html
    assert "docs.docker.com" in html                       # verified resource for missing Docker skill


def test_career_requires_fields(student_client, fake_ai):
    res = student_client.post("/career/", data={"education_level": "", "field_of_study": "", "interests": ""})
    assert res.status_code == 200
    assert fake_ai["careers"] == 0


# ---------------------------------------------------------------- roadmap
def test_roadmap_generation_and_progress(student_client, student, fake_ai, db):
    res = student_client.post("/career/roadmaps", data={"target_role": "Backend Developer",
                                                         "missing_skills": "Docker, REST APIs, AWS",
                                                         "hours_per_week": "10"})
    roadmap = LearningRoadmap.query.one()
    assert res.headers["Location"].endswith(f"/career/roadmaps/{roadmap.id}")
    assert roadmap.total_weeks == 9 and len(roadmap.items) == 3
    assert [i.stage for i in roadmap.items] == ["beginner", "intermediate", "advanced"]
    docker = roadmap.items[0]
    assert docker.resources[0]["verified"] is True and "docker.com" in docker.resources[0]["url"]
    assert any(r["verified"] is False and "google.com/search" in r["url"] for r in docker.resources)

    body = student_client.post(f"/career/roadmaps/items/{docker.id}/toggle", json={}).get_json()
    assert body["completed"] is True and body["progress"] == 33
    body = student_client.post(f"/career/roadmaps/items/{docker.id}/toggle", json={}).get_json()
    assert body["completed"] is False and body["progress"] == 0
    assert student_client.get(f"/career/roadmaps/{roadmap.id}").status_code == 200


def test_roadmap_privacy(client, student, other_student, fake_ai):
    login(client, student.email)
    client.post("/career/roadmaps", data={"target_role": "X Role", "missing_skills": "", "hours_per_week": "5"})
    roadmap = LearningRoadmap.query.one()
    item = roadmap.items[0]
    client.post("/auth/logout")
    login(client, other_student.email)
    assert client.get(f"/career/roadmaps/{roadmap.id}").status_code == 404
    assert client.post(f"/career/roadmaps/items/{item.id}/toggle", json={}).status_code == 404
    assert client.post(f"/career/roadmaps/{roadmap.id}/delete").status_code == 404
    assert RoadmapItem.query.filter_by(is_completed=True).count() == 0


def test_dashboard_shows_real_data(student_client, student, db, fake_ai):
    give_skills(db, student, "Python", "Flask", "SQL", "Git")
    student_client.post("/interview/", data={"job_role": "Python Developer", "difficulty": "Easy",
                                             "total_questions": "3"})
    html = student_client.get("/dashboard").data.decode()
    assert "Junior Python Developer" in html     # recommended job from matching
    assert "Started Easy interview for Python Developer" in html   # recent activity
    assert "Profile completion" in html
