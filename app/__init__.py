"""CareerAI application factory."""
import hmac
import os
import secrets

from flask import Flask, flash, g, jsonify, redirect, render_template, request
from markupsafe import Markup
from sqlalchemy import event
from sqlalchemy.engine import Engine

from config import config_by_name
from extensions import csrf, db, login_manager


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, connection_record):
    """SQLite ignores ON DELETE CASCADE unless foreign keys are switched on."""
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def create_app(config_name=None):
    config_name = config_name or os.getenv("FLASK_ENV", "development")
    if config_name == "production" and not os.getenv("SECRET_KEY"):
        raise RuntimeError("SECRET_KEY must be set in the environment when FLASK_ENV=production.")
    app = Flask(__name__)
    app.config.from_object(config_by_name.get(config_name, config_by_name["development"]))

    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)
    os.makedirs(app.config["GENERATED_FOLDER"], exist_ok=True)

    db.init_app(app)
    login_manager.init_app(app)
    csrf.init_app(app)

    from app import models  # noqa: F401  (register models with SQLAlchemy)

    @login_manager.unauthorized_handler
    def unauthorized():
        # fetch() calls must get JSON, not an HTML redirect, when the session has expired
        if _wants_json():
            return jsonify(ok=False, retryable=False,
                           error="Your session has expired. Please refresh the page and log in again."), 401
        from flask_login.utils import login_url
        flash(login_manager.login_message, login_manager.login_message_category)
        next_url = request.url if request.method == "GET" else None
        return redirect(login_url(login_manager.login_view, next_url=next_url))

    @login_manager.user_loader
    def load_user(session_id):
        # session_id is "<user id>:<password fingerprint>" (see User.get_id)
        try:
            raw_id, fingerprint = str(session_id).split(":", 1)
            user = db.session.get(models.User, int(raw_id))
        except (TypeError, ValueError):
            return None
        if user is None or not hmac.compare_digest(fingerprint, user.session_fingerprint):
            return None  # password changed since this session/cookie was issued
        return user

    # Blueprints
    from app.admin import bp as admin_bp
    from app.auth import bp as auth_bp
    from app.builder import bp as builder_bp
    from app.career import bp as career_bp
    from app.dashboard import bp as dashboard_bp
    from app.interview import bp as interview_bp
    from app.jobs import bp as jobs_bp
    from app.resume import bp as resume_bp

    app.register_blueprint(dashboard_bp)
    app.register_blueprint(auth_bp, url_prefix="/auth")
    app.register_blueprint(resume_bp, url_prefix="/resume")
    app.register_blueprint(builder_bp, url_prefix="/builder")
    app.register_blueprint(interview_bp, url_prefix="/interview")
    app.register_blueprint(career_bp, url_prefix="/career")
    app.register_blueprint(jobs_bp, url_prefix="/jobs")
    app.register_blueprint(admin_bp, url_prefix="/admin")

    from app.cli import register_cli
    register_cli(app)

    _register_template_helpers(app)
    _register_error_handlers(app)
    _register_security_headers(app)
    return app


def _register_template_helpers(app):
    @app.template_filter("datetime")
    def format_datetime(value, fmt="%d %b %Y, %H:%M"):
        # Stored times are naive UTC. The text is the UTC fallback; main.js rewrites it in the viewer's
        # local time zone. Only formatted digits/month names go into the markup, so it is safe.
        if not value:
            return "—"
        return Markup(f'<time datetime="{value.strftime("%Y-%m-%dT%H:%M:%S")}Z" data-utc>'
                      f'{value.strftime(fmt)} UTC</time>')

    @app.template_filter("date")
    def format_date(value, fmt="%d %b %Y"):
        return value.strftime(fmt) if value else "—"

    @app.template_filter("score_class")
    def score_class(score):
        if score is None:
            return "secondary"
        if score >= 75:
            return "success"
        if score >= 50:
            return "warning"
        return "danger"

    @app.template_filter("filesize")
    def filesize(num):
        num = num or 0
        return f"{num / 1024:.0f} KB" if num < 1024 * 1024 else f"{num / 1024 / 1024:.1f} MB"


def _wants_json():
    return request.is_json or request.accept_mimetypes.best == "application/json"


def _register_error_handlers(app):
    messages = {
        400: ("Bad request", "The request could not be understood. Please refresh and try again."),
        403: ("Access denied", "You do not have permission to view this page."),
        404: ("Page not found", "The page you are looking for does not exist or was moved."),
        405: ("Action not allowed", "This page cannot be used that way. Please go back and use the buttons provided."),
        413: ("File too large", "Uploaded files must be smaller than 5 MB."),
        500: ("Something went wrong", "An unexpected error occurred. Please try again later."),
    }

    def make_handler(code):
        def handler(error):
            if code == 500:
                db.session.rollback()
            title, message = messages[code]
            if _wants_json():
                return jsonify(ok=False, error=message), code
            return render_template("errors/error.html", code=code, title=title, message=message), code
        return handler

    for code in messages:
        app.register_error_handler(code, make_handler(code))

    from flask_wtf.csrf import CSRFError

    @app.errorhandler(CSRFError)
    def csrf_error(error):
        message = "Your session form token expired. Please refresh the page and try again."
        if _wants_json():
            return jsonify(ok=False, error=message), 400
        return render_template("errors/error.html", code=400, title="Security check failed",
                               message=message), 400


def _register_security_headers(app):
    # Content-Security-Policy: only our own (bundled) scripts and inline scripts carrying this
    # request's nonce may run, so any HTML injection that slipped past escaping could not execute script.
    @app.before_request
    def _make_csp_nonce():
        g.csp_nonce = secrets.token_urlsafe(16)

    @app.context_processor
    def _inject_csp_nonce():
        return {"csp_nonce": lambda: g.get("csp_nonce", "")}

    @app.after_request
    def set_headers(response):
        nonce = g.get("csp_nonce")
        if nonce:
            response.headers.setdefault("Content-Security-Policy", "; ".join([
                "default-src 'self'",
                f"script-src 'self' 'nonce-{nonce}'",
                "style-src 'self' 'unsafe-inline'",
                "font-src 'self'",
                "img-src 'self' data:",
                "connect-src 'self'",
                "object-src 'none'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors 'none'",
            ]))
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response
