"""Transparent, rule-based skill matching used by jobs, skill-gap and dashboard.

Matching algorithm (shown to users on the Jobs page):
    * Every job skill has a weight: required = 2, preferred = 1.
    * match % = (sum of weights of job skills the user has) / (sum of all job skill weights) x 100
    * Skill names are compared case-insensitively after normalising common aliases
      (e.g. "JS" -> "javascript", "ML" -> "machine learning").
"""
import unicodedata
from urllib.parse import quote_plus

from flask import g, has_request_context

from extensions import db

WEIGHTS = {"required": 2, "preferred": 1}

ALIASES = {
    "js": "javascript", "es6": "javascript", "ts": "typescript",
    "py": "python", "python3": "python",
    "html5": "html", "css3": "css",
    "reactjs": "react", "react.js": "react", "node": "node.js", "nodejs": "node.js",
    "ml": "machine learning", "dl": "deep learning", "sklearn": "scikit-learn",
    "postgres": "postgresql", "rest": "rest apis", "rest api": "rest apis", "restful apis": "rest apis",
    "oop": "oop", "object oriented programming": "oop", "object-oriented programming": "oop",
    "dsa": "data structures", "ci/cd pipelines": "ci/cd", "unit testing": "software testing",
    "testing": "software testing", "ms excel": "excel", "microsoft excel": "excel",
    "powerbi": "power bi", "aws cloud": "aws", "amazon web services": "aws",
    "ui": "ui design", "ux": "ux research", "github": "git",
}


def normalize(name):
    # casefold + accent folding mirrors MySQL's utf8mb4_unicode_ci, so two names the database would
    # treat as duplicates (unique skills.name) are also equal here ("Café" == "cafe", "ß" == "ss")
    key = unicodedata.normalize("NFKD", (name or "").casefold())
    key = "".join(ch for ch in key if not unicodedata.combining(ch))
    key = " ".join(key.split())
    return ALIASES.get(key, key)


def user_skill_set(user):
    return {normalize(us.skill.name) for us in user.skills}


def match_job(user_skills, job):
    """Return match details for one job given a set of normalised user skills."""
    matched, missing = [], []
    total = got = 0
    for js in sorted(job.skills, key=lambda s: (s.importance != "required", s.skill.name)):
        weight = WEIGHTS.get(js.importance, 1)
        total += weight
        entry = {"name": js.skill.name, "importance": js.importance}
        if normalize(js.skill.name) in user_skills:
            got += weight
            matched.append(entry)
        else:
            missing.append(entry)
    percent = round(100 * got / total) if total else 0
    return {"job": job, "percent": percent, "matched": matched, "missing": missing}


def rank_jobs(user, jobs, limit=None):
    skills = user_skill_set(user)
    results = sorted((match_job(skills, j) for j in jobs), key=lambda r: r["percent"], reverse=True)
    return results[:limit] if limit else results


def compare_skill_lists(user_skills, required):
    """Compare normalised user skills against a plain list of required skill names."""
    have = [s for s in required if normalize(s) in user_skills]
    missing = [s for s in required if normalize(s) not in user_skills]
    percent = round(100 * len(have) / len(required)) if required else 0
    return {"have": have, "missing": missing, "percent": percent}


def search_link(text):
    """A genuine web-search link for a resource name (used when it is not in our catalogue)."""
    return f"https://www.google.com/search?q={quote_plus(text)}"


def catalog_resources(skill_name, limit=3):
    """Verified resources from the learning_resources table for a skill name."""
    from app.models import LearningResource, Skill
    if not skill_name:
        return []
    # {normalised name: [skill ids]} built once per request (pages call this for many skills)
    index = g.get("_skill_index") if has_request_context() else None
    if index is None:
        index = {}
        for s in Skill.query.all():
            index.setdefault(normalize(s.name), []).append(s.id)
        if has_request_context():
            g._skill_index = index
    ids = index.get(normalize(skill_name))
    if not ids:
        return []
    rows = LearningResource.query.filter(LearningResource.skill_id.in_(ids)).limit(limit).all()
    return [{"title": r.title, "url": r.url, "provider": r.provider, "verified": True} for r in rows]


def build_resources(skill_name, ai_suggestions):
    """Verified catalogue links first, then AI suggestions as clearly-marked search links."""
    resources = catalog_resources(skill_name)
    known = {r["title"].lower() for r in resources}
    for name in ai_suggestions or []:
        if name.lower() not in known:
            resources.append({"title": name, "url": search_link(name), "provider": "Web search",
                              "verified": False})
    return resources[:5]


def get_or_create_skill(name, category="Other"):
    """Find a skill by (normalised) name or create it. Caller commits."""
    from app.models import Skill
    clean = " ".join(name.strip().split())[:80]
    if not clean:
        return None
    target = normalize(clean)
    for skill in Skill.query.all():
        if normalize(skill.name) == target:
            return skill
    skill = Skill(name=clean, category=category)
    db.session.add(skill)
    db.session.flush()
    return skill
