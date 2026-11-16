"""Database persistence, constraints and cascade tests."""
import pytest
from sqlalchemy.exc import IntegrityError

from app.models import (Interview, InterviewAnswer, InterviewQuestion, LearningResource, Resume, ResumeAnalysis,
                        Skill, User, UserSkill)
from tests.conftest import make_user


def test_seed_data_loaded(app):
    assert Skill.query.count() >= 40
    assert LearningResource.query.count() >= 25
    from app.models import Job
    assert Job.query.filter_by(is_sample=True).count() == 12


def test_seed_is_idempotent(app):
    from app.cli import seed_demo_data
    assert seed_demo_data() == {"skills": 0, "jobs": 0, "resources": 0, "templates": 0}


def test_unique_email(db):
    make_user(email="dup@test.com")
    with pytest.raises(IntegrityError):
        make_user(email="dup@test.com")
    db.session.rollback()


def test_unique_user_skill(db, student):
    skill = Skill.query.first()
    db.session.add(UserSkill(user_id=student.id, skill_id=skill.id))
    db.session.commit()
    db.session.add(UserSkill(user_id=student.id, skill_id=skill.id))
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()


def test_deleting_user_cascades(db, student):
    resume = Resume(user_id=student.id, original_filename="a.pdf", stored_filename="abc.pdf", file_type="pdf",
                    file_size=10, extracted_text="text")
    db.session.add(resume)
    db.session.flush()
    db.session.add(ResumeAnalysis(resume_id=resume.id, user_id=student.id, overall_score=50))
    interview = Interview(user_id=student.id, job_role="Dev", difficulty="Easy", total_questions=1)
    q = InterviewQuestion(question_number=1, question_text="Q?")
    interview.questions.append(q)
    db.session.add(interview)
    db.session.flush()
    db.session.add(InterviewAnswer(question_id=q.id, answer_text="A", score=50, technical_score=50,
                                   communication_score=50, relevance_score=50, problem_solving_score=50,
                                   confidence_score=50))
    db.session.commit()

    db.session.delete(student)
    db.session.commit()
    for model in (Resume, ResumeAnalysis, Interview, InterviewQuestion, InterviewAnswer):
        assert model.query.count() == 0, model.__name__


def test_profile_completion(db, student):
    assert student.profile_completion() == 8      # only full name filled (1 of 13)
    student.phone, student.location, student.headline, student.bio = "1", "L", "H", "B"
    student.education_level, student.institution, student.field_of_study = "BS", "U", "CS"
    student.graduation_year, student.interests, student.career_goal = 2026, "web", "dev"
    db.session.commit()
    assert student.profile_completion() == 85     # 11 of 13 (no skills / resume yet)


def test_password_hashing(student):
    assert student.password_hash.startswith(("scrypt:", "pbkdf2:"))
    assert not student.check_password("wrong")


def test_user_roles(db):
    admin = make_user(email="a@test.com", role=User.ROLE_ADMIN)
    assert admin.is_admin
