"""Flask-WTF forms (all include CSRF protection automatically)."""
import re

from flask_wtf import FlaskForm
from flask_wtf.file import FileField
from wtforms import (BooleanField, IntegerField, PasswordField, SelectField, StringField,
                     SubmitField, TextAreaField, URLField)
from wtforms.validators import (URL, DataRequired, Email, EqualTo, Length, NumberRange, Optional,
                                ValidationError)

EDUCATION_LEVELS = [
    ("", "Select education level"), ("Matriculation / O-Levels", "Matriculation / O-Levels"),
    ("Intermediate / A-Levels", "Intermediate / A-Levels"), ("Diploma", "Diploma"),
    ("Bachelor's (in progress)", "Bachelor's (in progress)"), ("Bachelor's", "Bachelor's"),
    ("Master's", "Master's"), ("PhD", "PhD"), ("Other", "Other"),
]


def strong_password(form, field):
    value = field.data or ""
    if len(value) < 8 or not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        raise ValidationError("Password must be at least 8 characters and contain letters and numbers.")


class RegistrationForm(FlaskForm):
    full_name = StringField("Full name", validators=[DataRequired(), Length(min=2, max=120)])
    email = StringField("Email", validators=[DataRequired(), Email(), Length(max=255)])
    password = PasswordField("Password", validators=[DataRequired(), strong_password, Length(max=128)])
    confirm_password = PasswordField("Confirm password",
                                     validators=[DataRequired(), EqualTo("password", "Passwords must match.")])
    accept_terms = BooleanField("I agree to use CareerAI responsibly",
                                validators=[DataRequired("You must accept to continue.")])
    submit = SubmitField("Create account")


class LoginForm(FlaskForm):
    email = StringField("Email", validators=[DataRequired(), Email(), Length(max=255)])
    password = PasswordField("Password", validators=[DataRequired(), Length(max=128)])
    remember = BooleanField("Remember me")
    submit = SubmitField("Log in")


class ProfileForm(FlaskForm):
    full_name = StringField("Full name", validators=[DataRequired(), Length(min=2, max=120)])
    headline = StringField("Headline", validators=[Optional(), Length(max=160)])
    phone = StringField("Phone", validators=[Optional(), Length(max=30)])
    location = StringField("Location", validators=[Optional(), Length(max=120)])
    bio = TextAreaField("About me", validators=[Optional(), Length(max=2000)])
    education_level = SelectField("Education level", choices=EDUCATION_LEVELS, validators=[Optional()])
    institution = StringField("Institution", validators=[Optional(), Length(max=160)])
    field_of_study = StringField("Field of study", validators=[Optional(), Length(max=120)])
    graduation_year = IntegerField("Graduation year", validators=[Optional(), NumberRange(1970, 2040)])
    interests = TextAreaField("Interests", validators=[Optional(), Length(max=1000)])
    career_goal = StringField("Career goal", validators=[Optional(), Length(max=255)])
    linkedin_url = URLField("LinkedIn URL", validators=[Optional(), URL(), Length(max=255)])
    github_url = URLField("GitHub URL", validators=[Optional(), URL(), Length(max=255)])
    submit = SubmitField("Save profile")


class ChangePasswordForm(FlaskForm):
    current_password = PasswordField("Current password", validators=[DataRequired()])
    new_password = PasswordField("New password", validators=[DataRequired(), strong_password, Length(max=128)])
    confirm_password = PasswordField("Confirm new password",
                                     validators=[DataRequired(), EqualTo("new_password", "Passwords must match.")])
    submit = SubmitField("Change password")


class AddSkillForm(FlaskForm):
    name = StringField("Skill", validators=[DataRequired(), Length(min=1, max=80)])
    proficiency = SelectField("Level", choices=[("beginner", "Beginner"), ("intermediate", "Intermediate"),
                                                ("advanced", "Advanced")])
    submit = SubmitField("Add skill")


class ResumeUploadForm(FlaskForm):
    resume = FileField("Resume (PDF or DOCX, max 5 MB)")
    target_role = StringField("Target job role (optional)", validators=[Optional(), Length(max=120)])
    submit = SubmitField("Upload & analyse")


class InterviewSetupForm(FlaskForm):
    job_role = StringField("Job role", validators=[DataRequired(), Length(min=2, max=120)])
    difficulty = SelectField("Difficulty", choices=[("Easy", "Easy"), ("Medium", "Medium"), ("Hard", "Hard")])
    total_questions = SelectField("Number of questions", choices=[("3", "3 questions (quick)"),
                                                                  ("5", "5 questions"),
                                                                  ("8", "8 questions (full)")], default="5")
    submit = SubmitField("Start interview")


class CareerProfileForm(FlaskForm):
    education_level = SelectField("Education level", choices=EDUCATION_LEVELS,
                                  validators=[DataRequired("Please select your education level.")])
    field_of_study = StringField("Field of study", validators=[DataRequired(), Length(max=120)])
    institution = StringField("Institution", validators=[Optional(), Length(max=160)])
    interests = TextAreaField("Interests", validators=[DataRequired(), Length(min=3, max=1000)])
    career_goal = StringField("Career goal (optional)", validators=[Optional(), Length(max=255)])
    submit = SubmitField("Get AI career recommendations")


class RoadmapForm(FlaskForm):
    target_role = StringField("Target role", validators=[DataRequired(), Length(min=2, max=120)])
    missing_skills = StringField("Skills to learn (comma separated)", validators=[Optional(), Length(max=600)])
    hours_per_week = SelectField("Study time per week", choices=[("5", "~5 hours"), ("10", "~10 hours"),
                                                                 ("15", "~15 hours"), ("20", "20+ hours")],
                                 default="10")
    submit = SubmitField("Generate roadmap")


class JobForm(FlaskForm):
    title = StringField("Job title", validators=[DataRequired(), Length(max=150)])
    company = StringField("Company", validators=[DataRequired(), Length(max=150)])
    location = StringField("Location", validators=[DataRequired(), Length(max=120)])
    job_type = SelectField("Job type", choices=[(t, t) for t in
                                                ("Full-time", "Part-time", "Internship", "Contract", "Remote")])
    experience_level = SelectField("Experience level", choices=[(t, t) for t in ("Entry", "Junior", "Mid", "Senior")])
    salary_range = StringField("Salary range", validators=[Optional(), Length(max=80)])
    description = TextAreaField("Description", validators=[DataRequired(), Length(max=5000)])
    apply_url = URLField("Application URL", validators=[Optional(), URL(), Length(max=500)])
    required_skills = StringField("Required skills (comma separated)", validators=[Optional(), Length(max=600)])
    preferred_skills = StringField("Preferred skills (comma separated)", validators=[Optional(), Length(max=600)])
    is_sample = BooleanField("Sample / demonstration listing", default=True)
    is_active = BooleanField("Active (visible to students)", default=True)
    submit = SubmitField("Save job")


class SkillForm(FlaskForm):
    name = StringField("Skill name", validators=[DataRequired(), Length(max=80)])
    category = StringField("Category", validators=[DataRequired(), Length(max=60)])
    submit = SubmitField("Save skill")


class RenameCategoryForm(FlaskForm):
    old_category = SelectField("Category", choices=[])
    new_category = StringField("New name", validators=[DataRequired(), Length(max=60)])
    submit = SubmitField("Rename")


class EmptyForm(FlaskForm):
    """Used for POST-only buttons (delete, toggle) so they carry a CSRF token."""
    submit = SubmitField("Submit")
