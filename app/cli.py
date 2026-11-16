"""Flask CLI commands for database setup.

    flask --app app init-db        # create database (MySQL) + tables + seed demo data
    flask --app app seed-db        # (re)insert demo skills, sample jobs, learning resources
    flask --app app create-admin   # create the admin account from ADMIN_* env vars or prompts
"""
import click
from flask import current_app
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from extensions import db


def _ensure_mysql_database(uri):
    """Create the MySQL database itself if it does not exist yet."""
    url = make_url(uri)
    if not url.drivername.startswith("mysql"):
        return
    server_engine = create_engine(url.set(database=None))
    with server_engine.connect() as conn:
        conn.execute(text(
            f"CREATE DATABASE IF NOT EXISTS `{url.database}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        ))
    server_engine.dispose()


def seed_demo_data():
    """Insert seed data idempotently. Returns a dict of counts inserted."""
    from app.models import Job, JobSkill, LearningResource, ResumeTemplate, Skill
    from app.seed_data import JOBS, LEARNING_RESOURCES, RESUME_TEMPLATES, SKILLS

    counts = {"skills": 0, "jobs": 0, "resources": 0, "templates": 0}
    skills_by_name = {s.name.lower(): s for s in Skill.query.all()}

    def get_skill(name, category="Other"):
        skill = skills_by_name.get(name.lower())
        if skill is None:
            skill = Skill(name=name, category=category)
            db.session.add(skill)
            skills_by_name[name.lower()] = skill
            counts["skills"] += 1
        return skill

    for category, names in SKILLS.items():
        for name in names:
            get_skill(name, category)
    db.session.flush()

    for data in JOBS:
        exists = Job.query.filter_by(title=data["title"], company=data["company"]).first()
        if exists:
            continue
        job = Job(**{k: v for k, v in data.items() if k != "skills"}, is_sample=True, is_active=True)
        for skill_name, importance in data["skills"].items():
            job.skills.append(JobSkill(skill=get_skill(skill_name), importance=importance))
        db.session.add(job)
        counts["jobs"] += 1

    for data in LEARNING_RESOURCES:
        if LearningResource.query.filter_by(url=data["url"]).first():
            continue
        skill = get_skill(data["skill"])
        db.session.add(LearningResource(skill=skill, **{k: v for k, v in data.items() if k != "skill"}))
        counts["resources"] += 1

    for data in RESUME_TEMPLATES:
        if not ResumeTemplate.query.filter_by(slug=data["slug"]).first():
            db.session.add(ResumeTemplate(**data))
            counts["templates"] += 1

    db.session.commit()
    return counts


def create_admin_account(email, password, name):
    from app.models import User

    email = email.strip().lower()
    user = User.query.filter_by(email=email).first()
    if user:
        user.role = User.ROLE_ADMIN
        user.set_password(password)
        created = False
    else:
        user = User(full_name=name, email=email, role=User.ROLE_ADMIN)
        user.set_password(password)
        db.session.add(user)
        created = True
    db.session.commit()
    return created


def register_cli(app):
    @app.cli.command("init-db")
    @click.option("--no-seed", is_flag=True, help="Create tables without demo data.")
    def init_db(no_seed):
        """Create the database, all tables and (optionally) demo data."""
        _ensure_mysql_database(current_app.config["SQLALCHEMY_DATABASE_URI"])
        db.create_all()
        click.echo("Tables created.")
        if not no_seed:
            click.echo(f"Seeded: {seed_demo_data()}")

    @app.cli.command("seed-db")
    def seed_db():
        """Insert demo skills, sample jobs, learning resources and resume templates."""
        click.echo(f"Seeded: {seed_demo_data()}")

    @app.cli.command("create-admin")
    @click.option("--email", default=None)
    @click.option("--name", default=None)
    def create_admin(email, name):
        """Create or promote an administrator account."""
        email = email or current_app.config.get("ADMIN_EMAIL") or click.prompt("Admin email")
        name = name or current_app.config.get("ADMIN_NAME") or "CareerAI Admin"
        password = current_app.config.get("ADMIN_PASSWORD") or click.prompt(
            "Admin password", hide_input=True, confirmation_prompt=True)
        from email_validator import EmailNotValidError, validate_email
        try:
            validate_email(email, check_deliverability=False)
        except EmailNotValidError as exc:
            raise click.ClickException(f"Invalid admin email ({exc}). The login form would reject it.")
        # same rule as the registration form (forms.strong_password)
        if len(password) < 8 or not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
            raise click.ClickException("Password must be at least 8 characters and contain letters and numbers.")
        created = create_admin_account(email, password, name)
        click.echo(f"Admin {'created' if created else 'updated'}: {email}")
