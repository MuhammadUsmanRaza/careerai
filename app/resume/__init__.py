from flask import Blueprint

bp = Blueprint("resume", __name__)

from app.resume import routes  # noqa: E402,F401
