"""Resume Builder: input validation, (de)serialisation and helpers.

The editor sends the whole resume as one JSON document. ``clean_payload``
validates every field server-side (types, lengths, URLs, dates, enumerations)
and returns either cleaned data or a list of user-readable errors. Nothing is
saved unless the whole document is valid.
"""
import re
from datetime import date

from email_validator import EmailNotValidError, validate_email

from app.models import GeneratedResume, ResumeSection, ResumeTemplate, utcnow
from extensions import db

MAX_ENTRIES = 25
SKILL_CATEGORIES = ("technical", "soft", "language")
SKILL_LEVELS = ("", "Beginner", "Intermediate", "Advanced", "Expert", "Native", "Fluent", "Conversational")
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")

PERSONAL_FIELDS = {  # field: (max length, required)
    "full_name": (120, True), "email": (255, False), "phone": (40, False), "address": (200, False),
    "linkedin_url": (255, False), "portfolio_url": (255, False), "summary": (2000, False),
}

# section key in the JSON  ->  (section_type in DB, {field: (kind, max_len)}, required fields)
SECTIONS = {
    "education": ("education", {
        "degree": ("text", 150), "institution": ("text", 160), "field": ("text", 120),
        "start": ("month", 7), "end": ("month", 7), "current": ("bool", 0), "grade": ("text", 40),
    }, ("degree", "institution")),
    "experience": ("experience", {
        "job_title": ("text", 120), "company": ("text", 150), "location": ("text", 120),
        "start": ("month", 7), "end": ("month", 7), "current": ("bool", 0),
        "responsibilities": ("longtext", 3000), "achievements": ("longtext", 2000),
    }, ("job_title", "company")),
    "skills": ("skill", {
        "name": ("text", 60), "category": ("choice", SKILL_CATEGORIES), "level": ("choice", SKILL_LEVELS),
    }, ("name",)),
    "projects": ("project", {
        "title": ("text", 150), "description": ("longtext", 2000), "technologies": ("text", 300),
        "url": ("url", 255),
    }, ("title",)),
    "certifications": ("certification", {
        "name": ("text", 150), "issuer": ("text", 150), "issue_date": ("month", 7), "url": ("url", 255),
    }, ("name",)),
}
LABELS = {"education": "Education", "experience": "Experience", "skills": "Skill", "projects": "Project",
          "certifications": "Certification"}


def _is_url(value):
    return bool(re.match(r"^https?://[^\s/$.?#][^\s]*$", value, re.IGNORECASE))


def _clean_text(value, max_len, multiline=False):
    if value is None or isinstance(value, (dict, list)):  # objects/arrays are never valid text: drop them
        return "", False
    text = str(value).replace("\r\n", "\n").replace("\x00", "")
    if not multiline:
        text = " ".join(text.split())
    else:
        text = "\n".join(line.rstrip() for line in text.split("\n")).strip()
        text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip(), len(text.strip()) > max_len


def clean_payload(payload):
    """Validate the editor JSON. Returns (cleaned_dict, errors_list)."""
    errors = []
    if not isinstance(payload, dict):
        return None, ["Invalid data."]
    cleaned = {}

    title, too_long = _clean_text(payload.get("title"), 120)
    if not title:
        errors.append("Resume title is required.")
    elif too_long:
        errors.append("Resume title must be at most 120 characters.")
    cleaned["title"] = title[:120]

    role, too_long = _clean_text(payload.get("target_role"), 120)
    if too_long:
        errors.append("Target role must be at most 120 characters.")
    cleaned["target_role"] = role[:120] or None

    slug = str(payload.get("template") or "")
    template = ResumeTemplate.query.filter_by(slug=slug, is_active=True).first()
    if template is None:
        errors.append("Please choose a valid template.")
    cleaned["template"] = template

    personal = payload.get("personal") if isinstance(payload.get("personal"), dict) else {}
    cleaned["personal"] = {}
    for field, (max_len, required) in PERSONAL_FIELDS.items():
        value, too_long = _clean_text(personal.get(field), max_len, multiline=(field == "summary"))
        label = field.replace("_", " ").replace("url", "URL").capitalize()
        if required and not value:
            errors.append(f"{label} is required.")
        if too_long:
            errors.append(f"{label} must be at most {max_len} characters.")
        if value and field == "email":
            try:
                validate_email(value, check_deliverability=False)
            except EmailNotValidError:
                errors.append("Email address is not valid.")
        if value and field.endswith("_url") and not _is_url(value):
            errors.append(f"{label} must start with http:// or https://.")
        cleaned["personal"][field] = value[:max_len]

    for key, (_type, schema, required) in SECTIONS.items():
        items = payload.get(key) or []
        if not isinstance(items, list):
            errors.append(f"Invalid {LABELS[key].lower()} data.")
            items = []
        if len(items) > MAX_ENTRIES:
            errors.append(f"At most {MAX_ENTRIES} {LABELS[key].lower()} entries are allowed.")
            items = items[:MAX_ENTRIES]
        cleaned[key] = []
        for index, item in enumerate(items, start=1):
            if not isinstance(item, dict):
                continue
            entry = {}
            for field, (kind, limit) in schema.items():
                raw = item.get(field)
                if kind == "bool":
                    entry[field] = bool(raw)
                    continue
                if kind == "choice":
                    value = str(raw or "")
                    if value not in limit:
                        errors.append(f"{LABELS[key]} {index}: invalid {field}.")
                        value = limit[0]
                    entry[field] = value
                    continue
                value, too_long = _clean_text(raw, limit, multiline=(kind == "longtext"))
                if too_long:
                    errors.append(f"{LABELS[key]} {index}: {field.replace('_', ' ')} must be at most {limit} characters.")
                if value and kind == "month" and not MONTH_RE.match(value):
                    errors.append(f"{LABELS[key]} {index}: {field.replace('_', ' ')} must be a month (YYYY-MM).")
                if value and kind == "url" and not _is_url(value):
                    errors.append(f"{LABELS[key]} {index}: URL must start with http:// or https://.")
                entry[field] = value[:limit]
            # Completely empty entries are ignored (e.g. an "Add" click with nothing typed)
            if not any(v for k, v in entry.items() if k not in ("category", "level", "current")):
                continue
            for field in required:
                if not entry.get(field):
                    errors.append(f"{LABELS[key]} {index}: {field.replace('_', ' ')} is required.")
            if entry.get("start") and entry.get("end") and not entry.get("current") and entry["end"] < entry["start"]:
                errors.append(f"{LABELS[key]} {index}: end date is before start date.")
            if entry.get("current"):
                entry["end"] = ""
            cleaned[key].append(entry)
    return cleaned, errors


def apply_payload(resume, cleaned):
    """Write validated data into a GeneratedResume (sections are replaced)."""
    resume.title = cleaned["title"]
    resume.target_role = cleaned["target_role"]
    resume.template = cleaned["template"]
    for field, value in cleaned["personal"].items():
        setattr(resume, field, value or None if field != "full_name" else value)
    resume.sections.clear()
    db.session.flush()
    for key, (section_type, _schema, _req) in SECTIONS.items():
        for position, entry in enumerate(cleaned[key]):
            resume.sections.append(ResumeSection(section_type=section_type, position=position, data=entry))
    resume.content_updated_at = utcnow()


def resume_to_dict(resume):
    """Serialise for the editor / preview / PDF (same structure as the payload)."""
    data = {
        "id": resume.id,
        "title": resume.title,
        "target_role": resume.target_role or "",
        "template": resume.template.slug,
        "personal": {f: getattr(resume, f) or "" for f in PERSONAL_FIELDS},
    }
    for key, (section_type, _schema, _req) in SECTIONS.items():
        data[key] = [dict(s.data) for s in sorted(resume.entries(section_type), key=lambda s: s.position)]
    return data


def prefill_from_profile(resume, user):
    """Start a new resume with data the student has ALREADY entered in their profile."""
    resume.full_name = user.full_name
    resume.email = user.email
    resume.phone = user.phone
    resume.address = user.location
    resume.linkedin_url = user.linkedin_url or None
    resume.portfolio_url = user.github_url or None
    resume.summary = user.bio
    resume.target_role = user.career_goal[:120] if user.career_goal else None
    if user.institution or user.field_of_study:
        resume.sections.append(ResumeSection(section_type="education", position=0, data={
            "degree": user.education_level or "", "institution": user.institution or "",
            "field": user.field_of_study or "", "start": "",
            "end": f"{user.graduation_year}-06" if user.graduation_year else "", "current": False, "grade": ""}))
    level_map = {"beginner": "Beginner", "intermediate": "Intermediate", "advanced": "Advanced"}
    for position, us in enumerate(sorted(user.skills, key=lambda s: s.skill.name)):
        category = "soft" if us.skill.category == "Soft Skills" else "technical"
        resume.sections.append(ResumeSection(section_type="skill", position=position, data={
            "name": us.skill.name, "category": category, "level": level_map.get(us.proficiency, "")}))


def duplicate(resume):
    copy = GeneratedResume(user_id=resume.user_id, template_id=resume.template_id,
                           title=(f"Copy of {resume.title}")[:120], target_role=resume.target_role,
                           full_name=resume.full_name, email=resume.email, phone=resume.phone,
                           address=resume.address, linkedin_url=resume.linkedin_url,
                           portfolio_url=resume.portfolio_url, summary=resume.summary)
    for s in resume.sections:
        copy.sections.append(ResumeSection(section_type=s.section_type, position=s.position, data=dict(s.data)))
    return copy


MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def format_month(value):
    if not value or not MONTH_RE.match(value):
        return value or ""
    year, month = value.split("-")
    return f"{MONTHS[int(month) - 1]} {year}"


def date_range(entry):
    start = format_month(entry.get("start"))
    end = "Present" if entry.get("current") else format_month(entry.get("end"))
    if start and end:
        return f"{start} – {end}"
    return start or end


def bullet_lines(text):
    lines = []
    for line in (text or "").split("\n"):
        line = line.strip().lstrip("-•*·").strip()
        if line:
            lines.append(line)
    return lines


def to_plain_text(data):
    """Plain-text version of a built resume (used as context for AI prompts)."""
    p = data["personal"]
    out = [p["full_name"], " | ".join(v for v in (p["email"], p["phone"], p["address"], p["linkedin_url"],
                                                  p["portfolio_url"]) if v)]
    if p["summary"]:
        out += ["", "SUMMARY", p["summary"]]
    if data["experience"]:
        out += ["", "EXPERIENCE"]
        for e in data["experience"]:
            out.append(f"{e['job_title']} — {e['company']} ({date_range(e)})")
            out += [f"- {line}" for line in bullet_lines(e["responsibilities"]) + bullet_lines(e["achievements"])]
    if data["education"]:
        out += ["", "EDUCATION"]
        for e in data["education"]:
            out.append(f"{e['degree']} {('in ' + e['field']) if e['field'] else ''}, {e['institution']} "
                       f"({date_range(e)}) {e['grade']}".strip())
    if data["skills"]:
        out += ["", "SKILLS", ", ".join(s["name"] for s in data["skills"])]
    if data["projects"]:
        out += ["", "PROJECTS"]
        for pr in data["projects"]:
            out.append(f"{pr['title']}: {pr['description']} [{pr['technologies']}]")
    if data["certifications"]:
        out += ["", "CERTIFICATIONS"]
        out += [f"{c['name']} — {c['issuer']} {format_month(c['issue_date'])}" for c in data["certifications"]]
    return "\n".join(out).strip()


def today_month():
    return date.today().strftime("%Y-%m")
