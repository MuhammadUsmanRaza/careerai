"""Registration, login and logout."""
from urllib.parse import urlsplit

from flask import flash, redirect, render_template, request, url_for
from sqlalchemy.exc import IntegrityError
from flask_login import current_user, login_required, login_user, logout_user

from app.auth import bp, throttle
from app.forms import LoginForm, RegistrationForm
from app.models import User, utcnow
from extensions import db


def _home_for(user):
    return url_for("admin.dashboard") if user.is_admin else url_for("dashboard.index")


def _safe_next(target):
    """Only allow redirects to relative paths on this site (prevents open redirects)."""
    if not target:
        return None
    parts = urlsplit(target)
    if (parts.scheme or parts.netloc or not target.startswith("/") or target.startswith("//")
            or "\\" in target or any(ord(ch) < 32 for ch in target)):
        return None
    return target


@bp.route("/register", methods=["GET", "POST"])
def register():
    if current_user.is_authenticated:
        return redirect(_home_for(current_user))
    form = RegistrationForm()
    if form.validate_on_submit():
        email = form.email.data.strip().lower()
        if User.query.filter_by(email=email).first():
            form.email.errors.append("An account with this email already exists.")
        else:
            user = User(full_name=form.full_name.data.strip(), email=email, role=User.ROLE_STUDENT)
            user.set_password(form.password.data)
            db.session.add(user)
            try:
                db.session.commit()
            except IntegrityError:  # the same email registered concurrently
                db.session.rollback()
                form.email.errors.append("An account with this email already exists.")
                return render_template("auth/register.html", form=form)
            login_user(user)
            user.last_login_at = utcnow()
            db.session.commit()
            flash("Welcome to CareerAI! Start by completing your profile and adding your skills.", "success")
            return redirect(url_for("dashboard.profile"))
    return render_template("auth/register.html", form=form)


@bp.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(_home_for(current_user))
    form = LoginForm()
    if form.validate_on_submit():
        email = form.email.data.strip().lower()
        wait = throttle.seconds_locked(email, request.remote_addr)
        if wait:
            flash(f"Too many failed login attempts. Please try again in {wait // 60 + 1} minute(s).", "danger")
            return render_template("auth/login.html", form=form), 429
        user = User.query.filter_by(email=email).first()
        if user is None or not user.check_password(form.password.data):
            throttle.record_failure(email, request.remote_addr)
            flash("Invalid email or password.", "danger")
        elif not user.is_active:
            flash("This account has been deactivated. Please contact the administrator.", "danger")
        else:
            throttle.reset(email, request.remote_addr)
            login_user(user, remember=form.remember.data)
            user.last_login_at = utcnow()
            db.session.commit()
            flash(f"Welcome back, {user.first_name}!", "success")
            return redirect(_safe_next(request.args.get("next")) or _home_for(user))
    return render_template("auth/login.html", form=form)


@bp.route("/logout", methods=["POST"])
@login_required
def logout():
    logout_user()
    flash("You have been logged out.", "info")
    return redirect(url_for("auth.login"))
