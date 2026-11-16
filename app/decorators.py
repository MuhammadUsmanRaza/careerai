"""Authorization decorators and small request helpers."""
from functools import wraps
from urllib.parse import urlsplit

from flask import abort, request
from flask_login import current_user, login_required


def admin_required(view):
    """Allow only logged-in administrators."""
    @wraps(view)
    @login_required
    def wrapped(*args, **kwargs):
        if not current_user.is_admin:
            abort(403)
        return view(*args, **kwargs)
    return wrapped


def student_required(view):
    """Allow only logged-in students (admins manage the platform, not a career profile)."""
    @wraps(view)
    @login_required
    def wrapped(*args, **kwargs):
        if current_user.is_admin:
            abort(403)
        return view(*args, **kwargs)
    return wrapped


def get_owned_or_404(model, object_id, owner_attr="user_id"):
    """Fetch a record and make sure it belongs to the current user.

    Returns 404 (not 403) for other users' records so their existence is not revealed.
    """
    from extensions import db
    obj = db.session.get(model, object_id)
    if obj is None or getattr(obj, owner_attr) != current_user.id:
        abort(404)
    return obj


def safe_referrer(default):
    """The Referer path if it points at this site, otherwise ``default`` (avoids open redirects)."""
    ref = request.referrer
    if ref:
        parts = urlsplit(ref)
        if parts.netloc == request.host and parts.path.startswith("/") and not parts.path.startswith("//"):
            return parts.path + (f"?{parts.query}" if parts.query else "")
    return default
