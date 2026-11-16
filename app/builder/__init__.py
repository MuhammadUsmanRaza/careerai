from flask import Blueprint

bp = Blueprint("builder", __name__)

from app.builder import routes  # noqa: E402,F401
